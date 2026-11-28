import { app } from "electron";
import { existsSync, watch, type FSWatcher } from "node:fs";
import path from "node:path";
import os from "node:os";
import type { Store } from "../database/connection";
import { plasmaSnapshot, writePlasmaSnapshot } from "./snapshot";
import { PLASMA_ID, installPlasmaWidget } from "./install";
export class PlasmaDesktop {
  private watcher?: FSWatcher;
  private timer?: ReturnType<typeof setTimeout>;
  private signature = "";
  private installing: Promise<{ added: boolean; message: string }> | null =
    null;
  constructor(
    private store: Store,
    private report: (error: unknown) => void,
  ) {
    this.publish();
    try {
      this.watcher = watch(
        path.join(store.folder, "data"),
        (_event, filename) => {
          if (
            !filename ||
            !/^dashp\.sqlite3(?:-wal|-shm)?$/.test(String(filename))
          )
            return;
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.publish(), 250);
        },
      );
    } catch (error) {
      this.report(error);
    }
  }
  publish() {
    try {
      const snapshot = this.store.snapshot(),
        signature = JSON.stringify(plasmaSnapshot(snapshot));
      if (signature !== this.signature) {
        writePlasmaSnapshot(this.store.folder, snapshot);
        this.signature = signature;
      }
    } catch (error) {
      this.report(error);
    }
  }
  status() {
    const dataHome =
      process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local/share");
    return {
      supported: process.platform === "linux",
      installed: existsSync(
        path.join(dataHome, "plasma/plasmoids", PLASMA_ID, "metadata.json"),
      ),
    };
  }
  async add() {
    if (this.installing) return this.installing;
    this.installing = this.installAndAdd().finally(() => {
      this.installing = null;
    });
    return this.installing;
  }
  private async installAndAdd() {
    if (process.platform !== "linux")
      throw new Error("Native Plasma widgets require KDE Plasma 6 on Linux");
    this.publish();
    const folder = app.isPackaged
      ? path.join(process.resourcesPath, "plasma", PLASMA_ID)
      : path.join(app.getAppPath(), "plasma", PLASMA_ID);
    return installPlasmaWidget(folder, this.status().installed);
  }

  close() {
    this.publish();
    clearTimeout(this.timer);
    this.watcher?.close();
  }
}
