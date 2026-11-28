import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { packageScript } from "./package-target.mjs";

try {
  const script = packageScript();
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error("Run this command with npm run package.");
  console.log(`Building dashP from source using ${script}…`);
  const child = spawn(process.execPath, [npm, "run", script], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    stdio: "inherit",
  });
  child.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
    if (code === 0) console.log("Your installable file is in release/.");
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
