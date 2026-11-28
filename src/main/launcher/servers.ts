import { spawn, type ChildProcess } from "node:child_process";
import { access, stat } from "node:fs/promises";
import type { Project, ServerState } from "../../shared/types";
import {
  serverShell,
  splitCommand,
  windowsEditorCommand,
  resolveWindowsEditor,
} from "./platform";

async function ensureFolder(p: Project) {
  if (p.is_missing)
    throw new Error(
      "This project is missing. Restore its folder and rescan first.",
    );
  await access(p.folder_path);
  if (!(await stat(p.folder_path)).isDirectory())
    throw new Error("Project folder is not a directory");
}
export async function openEditor(p: Project, command: string) {
  await ensureFolder(p);
  const [executable, ...args] = splitCommand(command);
  let program = executable;
  let argumentsList = [...args, p.folder_path];
  let extraEnv: Record<string, string> = {};
  if (process.platform === "win32") {
    const resolved = await resolveWindowsEditor(executable, p.folder_path);
    const windows = windowsEditorCommand([resolved, ...args], p.folder_path);
    program = process.env.ComSpec || "cmd.exe";
    argumentsList = windows.args;
    extraEnv = windows.env;
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(program, argumentsList, {
      cwd: p.folder_path,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      windowsVerbatimArguments: process.platform === "win32",
      env: { ...process.env, ...extraEnv },
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
export class Servers {
  private children = new Map<string, ChildProcess>();
  private states = new Map<string, ServerState>();
  private notifyTimer: ReturnType<typeof setTimeout> | undefined;
  constructor(private changed: (states: ServerState[]) => void) {}
  list() {
    return [...this.states.values()].map((s) => ({ ...s }));
  }
  private append(id: string, text: string) {
    const state = this.states.get(id);
    if (!state) return;
    state.log = (state.log + text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")).slice(
      -64000,
    );
    if (!this.notifyTimer)
      this.notifyTimer = setTimeout(() => {
        this.notifyTimer = undefined;
        this.changed(this.list());
      }, 100);
  }
  async start(p: Project) {
    await ensureFolder(p);
    if (!p.dev_server_command.trim())
      throw new Error("Set a dev server command in project details first.");
    if (this.children.has(p.id))
      throw new Error("This project server is already running");
    const shell = serverShell(p.dev_server_command);
    const child = spawn(shell.executable, shell.args, {
      cwd: p.folder_path,
      windowsVerbatimArguments: process.platform === "win32",
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.children.set(p.id, child);
    this.states.set(p.id, {
      projectId: p.id,
      running: true,
      log: `$ ${p.dev_server_command}\n`,
    });
    this.changed(this.list());
    child.stdout?.on("data", (data) => this.append(p.id, data.toString()));
    child.stderr?.on("data", (data) => this.append(p.id, data.toString()));
    child.once("error", (e) => {
      this.append(p.id, `\nCould not start: ${e.message}\n`);
      this.finish(p.id);
    });
    child.once("exit", (code, signal) => {
      this.append(p.id, `\nProcess exited (${signal ?? code ?? "unknown"}).\n`);
      this.finish(p.id);
    });
  }
  private finish(id: string) {
    // Kill descendants even if the shell exits first.
    const child = this.children.get(id);
    if (process.platform !== "win32" && child?.pid) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
    }
    this.children.delete(id);
    const state = this.states.get(id);
    if (state) state.running = false;
    this.changed(this.list());
  }
  async stop(id: string) {
    const child = this.children.get(id);
    if (!child?.pid) return;
    const pid = child.pid;
    if (process.platform === "win32") {
      await new Promise<void>((resolve) => {
        const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
          windowsHide: true,
        });
        killer.once("exit", () => resolve());
        killer.once("error", () => {
          child.kill();
          resolve();
        });
      });
    } else {
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        child.kill();
      }
      await new Promise<void>((resolve) => {
        // Wait for descendants too: a shell may exit before the server it started.
        const start = Date.now();
        const poll = setInterval(() => {
          try {
            process.kill(-pid, 0);
          } catch {
            clearInterval(poll);
            resolve();
            return;
          }
          if (Date.now() - start >= 1800) {
            try {
              process.kill(-pid, "SIGKILL");
            } catch {}
            clearInterval(poll);
            resolve();
          }
        }, 50);
      });
    }
  }
  async stopAll() {
    await Promise.all([...this.children.keys()].map((id) => this.stop(id)));
  }
}
