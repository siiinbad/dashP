import { test } from "node:test";
import assert from "node:assert/strict";
import {
  splitCommand,
  serverShell,
  windowsEditorCommand,
  resolveWindowsEditor,
} from "../src/main/launcher/platform";
import { Servers, openEditor } from "../src/main/launcher/servers";
import type { Project } from "../src/shared/types";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
test("editor parser preserves path arguments and shell choice is platform aware", () => {
  assert.deepEqual(
    splitCommand('"C:\\Program Files\\Editor\\app.exe" --reuse-window'),
    ["C:\\Program Files\\Editor\\app.exe", "--reuse-window"],
  );
  assert.deepEqual(splitCommand("code --wait"), ["code", "--wait"]);
  assert.throws(() => splitCommand('"unterminated'));
  assert.equal(serverShell("npm run dev", "linux").executable, "/bin/bash");
  assert.deepEqual(serverShell("npm run dev", "win32").args, [
    "/d",
    "/s",
    "/c",
    '"npm run dev"',
  ]);
  const launch = windowsEditorCommand(
    ["C:\\Program Files\\Editor\\code.cmd", "--wait"],
    "C:\\Projects\\A & B %test%!",
  );
  assert.equal(launch.env.DASHP_EDITOR_ARG_2, "C:\\Projects\\A & B %test%!");
  assert.ok(!launch.args.at(-1)!.includes("A & B"));
  assert.equal(launch.args[1], "/v:off");
});
test("Windows editor lookup finds cmd launchers on PATH and reports missing executables", async () => {
  const expected = "C:\\Program Files\\Code\\bin\\code.CMD";
  const visited: string[] = [];
  const lookup = async (name: string) => {
    visited.push(name);
    return name === expected;
  };
  const env = {
    Path: 'C:\\Apps;"C:\\Program Files\\Code\\bin"',
    PATHEXT: ".EXE;.CMD",
  };
  assert.equal(
    await resolveWindowsEditor("code", "C:\\UntrustedProject", env, lookup),
    expected,
  );
  assert.ok(visited.every((name) => !name.startsWith("C:\\UntrustedProject")));
  await assert.rejects(
    resolveWindowsEditor(
      "missing-editor",
      "C:\\Projects",
      env,
      async () => false,
    ),
    /Editor executable not found/,
  );
});
test("server launcher captures output, stops processes, and rejects missing folders", async () => {
  if (process.platform === "win32") return;
  const servers = new Servers(() => {});
  const project = {
    id: crypto.randomUUID(),
    folder_path: os.tmpdir(),
    is_missing: false,
    dev_server_command: 'printf "server ready\\n"; sleep 30',
  } as Project;
  await servers.start(project);
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(servers.list()[0].running, true);
  assert.match(servers.list()[0].log, /server ready/);
  await assert.rejects(servers.start(project));
  await servers.stopAll();
  assert.equal(servers.list()[0].running, false);
  await assert.rejects(servers.start({ ...project, is_missing: true }));
});
test("editor launch passes paths with spaces and shell characters as a single argument", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-editor-"));
  try {
    const folder = path.join(dir, "A & B %test%!");
    await mkdir(folder);
    const script = path.join(dir, "editor.cjs");
    const output = path.join(dir, "args.json");
    await writeFile(
      script,
      'require("node:fs").writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)))',
    );
    await openEditor(
      {
        id: crypto.randomUUID(),
        folder_path: folder,
        is_missing: false,
      } as Project,
      `"${process.execPath}" "${script}" "${output}"`,
    );
    let args;
    for (let i = 0; i < 100; i++) {
      try {
        args = JSON.parse(await readFile(output, "utf8"));
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
    }
    assert.deepEqual(args, [folder]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
