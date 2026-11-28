import path from "node:path";
import { stat } from "node:fs/promises";

export async function resolveWindowsEditor(
  executable: string,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
  isFile: (name: string) => Promise<boolean> = async (name) => {
    try {
      return (await stat(name)).isFile();
    } catch {
      return false;
    }
  },
) {
  const explicit =
    path.win32.isAbsolute(executable) || /[\\/]|^[a-z]:/i.test(executable);
  const directories = explicit
    ? [""]
    : (env.PATH ?? env.Path ?? "")
        .split(";")
        .map((value) => value.replace(/^"|"$/g, ""))
        .filter(Boolean);
  const extensions = path.win32.extname(executable)
    ? [""]
    : (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";");
  for (const directory of directories)
    for (const extension of extensions) {
      const candidate = explicit
        ? path.win32.resolve(cwd, executable + extension)
        : path.win32.join(directory, executable + extension);
      if (await isFile(candidate)) return candidate;
    }
  throw new Error(
    "Editor executable not found. Check the editor command in Settings.",
  );
}

export function splitCommand(input: string): string[] {
  // Preserve Windows path backslashes; quotes delimit arguments without invoking a shell.
  const args: string[] = [];
  let value = "";
  let quote = "";
  let started = false;
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = "";
      else value += ch;
      started = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) {
        args.push(value);
        value = "";
        started = false;
      }
    } else {
      value += ch;
      started = true;
    }
  }
  if (quote) throw new Error("Editor command contains an unmatched quote");
  if (started) args.push(value);
  if (!args.length || !args[0] || args.some((a) => a.includes("\0")))
    throw new Error("Enter a valid editor command");
  return args;
}
export function serverShell(command: string, platform = process.platform) {
  if (platform === "win32")
    return {
      executable: process.env.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c", `"${command}"`],
    };
  return { executable: "/bin/bash", args: ["-lc", command] };
}
export function windowsEditorCommand(args: string[], folder: string) {
  // cmd expands these variables once inside quotes. User folder names are never
  // concatenated into shell syntax, including paths containing &, !, or %.
  const values = [...args, folder];
  if (values.some((value) => /["\r\n\0]/.test(value)))
    throw new Error(
      "Editor arguments contain unsupported quotes or control characters",
    );
  const env = Object.fromEntries(
    values.map((value, i) => [`DASHP_EDITOR_ARG_${i}`, value]),
  );
  const line = values.map((_, i) => `"%DASHP_EDITOR_ARG_${i}%"`).join(" ");
  return { args: ["/d", "/v:off", "/s", "/c", `"${line}"`], env };
}
