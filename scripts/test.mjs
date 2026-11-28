import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import electron from "electron";
const files = readdirSync("tests")
  .filter((x) => x.endsWith(".test.ts"))
  .map((x) => `tests/${x}`);
for (const file of files) {
  const result = spawnSync(electron, ["--import", "tsx", file], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
