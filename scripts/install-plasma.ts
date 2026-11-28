import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/main/database/connection";
import { writePlasmaSnapshot } from "../src/main/plasma/snapshot";
import { PLASMA_ID, installPlasmaWidget } from "../src/main/plasma/install";
async function main() {
  if (process.platform !== "linux")
    throw new Error("This installer is for KDE Plasma 6 on Linux");
  const config =
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  const data =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local/share");
  const folder = path.join(config, "dashP");
  if (existsSync(path.join(folder, "data/dashp.sqlite3"))) {
    const store = await Store.open(folder);
    try {
      writePlasmaSnapshot(folder, store.snapshot());
    } finally {
      store.close();
    }
  }
  const result = await installPlasmaWidget(
    path.resolve("plasma", PLASMA_ID),
    existsSync(path.join(data, "plasma/plasmoids", PLASMA_ID, "metadata.json")),
  );
  console.log(result.message);
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
