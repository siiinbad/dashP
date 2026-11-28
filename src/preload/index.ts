import { contextBridge, ipcRenderer } from "electron";
import type { DesktopAPI } from "../shared/types";
import { tilesAPI } from "./tiles-api";
const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args);
const subscribe = (channel: string, listener: (...args: any[]) => void) => {
  const fn = (_event: unknown, value: unknown) => listener(value);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};
const api: DesktopAPI = {
  platform: process.platform,
  plasmaStatus: call("plasma-status"),
  addPlasmaWidget: call("plasma-add"),
  snapshot: call("snapshot"),
  chooseFolder: call("choose-folder"),
  rescan: call("rescan"),
  updateSettings: call("settings"),
  updateProject: call("project"),
  addTask: call("task-add"),
  updateTask: call("task-update"),
  deleteTask: call("task-delete"),
  reorderTasks: call("task-order"),
  saveLayout: call("layout"),
  resetLayout: call("layout-reset"),
  addDashboard: call("dashboard-add"),
  exportData: call("export"),
  previewImport: call("import-preview"),
  importData: call("import"),
  openEditor: call("editor"),
  startServer: call("server-start"),
  stopServer: call("server-stop"),
  servers: call("servers"),
  pinWidget: call("desktop-pin"),
  addDesktopWidget: call("desktop-add"),
  updateDesktopWidget: call("desktop-config"),
  showDesktop: call("show-desktop"),
  unpinWidget: call("desktop-unpin"),
  setWidgetAlwaysOnTop: call("desktop-top"),
  updateWidgetConfig: call("widget-config"),
  desktopCapabilities: call("desktop-capabilities"),
  showDashboard: call("show-dashboard"),
  quit: call("quit"),
  onChanged: (listener) => subscribe("changed", listener),
  onScan: (listener) => subscribe("scan", listener),
  onServers: (listener) => subscribe("servers-changed", listener),
  onNavigate: (listener) => subscribe("navigate", listener),
};
contextBridge.exposeInMainWorld("dashp", api);
contextBridge.exposeInMainWorld("tiles", tilesAPI);
