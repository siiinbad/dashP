import path from "node:path";
import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import type { App } from "electron";
export function quoteDesktopArg(value: string) {
  if (/[\0\r\n]/.test(value)) throw new Error("Invalid startup path");
  return `"${value
    .replace(/%/g, "%%")
    .replace(/[\\"`$]/g, "\\$&")
    .replace(/\\/g, "\\\\")}"`;
}
export function launchCommand(
  app: Pick<App, "isPackaged" | "getAppPath">,
  executable = process.execPath,
  appImage = process.env.APPIMAGE,
) {
  return {
    path: appImage || executable,
    args: [
      ...(!app.isPackaged && !appImage ? [app.getAppPath()] : []),
      ...(process.platform === "linux"
        ? ["--ozone-platform=x11", "--class=dashP-tile"]
        : []),
      "--tiles-only",
    ],
  };
}
export async function setAutostart(
  enabled: boolean,
  app: Pick<App, "isPackaged" | "getAppPath" | "setLoginItemSettings">,
  configDir: string,
  platform = process.platform,
  command = launchCommand(app),
) {
  if (platform === "win32") {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: command.path,
      args: command.args,
      name: "dashP Tiles",
    });
    return;
  }
  if (platform !== "linux")
    throw new Error("Login startup is supported on Linux and Windows");
  const folder = path.join(configDir, "autostart"),
    file = path.join(folder, "dashp.desktop");
  if (!enabled) {
    try {
      const text = await readFile(file, "utf8");
      if (!text.includes("X-dashP-Owned=true"))
        throw new Error(
          `An existing ${file} was not created by dashP; it was left intact.`,
        );
      await unlink(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return;
  }
  try {
    const prior = await readFile(file, "utf8");
    if (!prior.includes("X-dashP-Owned=true"))
      throw new Error(
        `An existing ${file} was not created by dashP; it was left intact.`,
      );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await mkdir(folder, { recursive: true });
  const text = `[Desktop Entry]\nType=Application\nName=dashP desktop tiles\nComment=Restore your dashP desktop tiles\nExec=${[command.path, ...command.args].map(quoteDesktopArg).join(" ")}\nTerminal=false\nStartupNotify=false\nX-dashP-Owned=true\n`;
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, text, { mode: 0o600 });
  await rename(temp, file);
}
