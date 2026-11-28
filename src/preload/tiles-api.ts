import { ipcRenderer } from "electron";
import type { TilesAPI } from "../shared/tiles";
const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args);
const subscribe = (channel: string, listener: (...args: any[]) => void) => {
  const handler = (_event: unknown, value: unknown) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};
export const tilesAPI: TilesAPI = {
  state: call("tiles:state"),
  projects: call("tiles:get-projects"),
  openPicker: call("tiles:picker"),
  save: call("tiles:save"),
  remove: call("tiles:remove"),
  edit: call("tiles:edit"),
  gesture: call("tiles:gesture"),
  nudge: call("tiles:nudge"),
  autostart: call("tiles:autostart"),
  dashboard: call("tiles:dashboard"),
  quit: call("tiles:quit"),
  onState: (listener) => subscribe("tiles:state", listener),
  onProjects: (listener) => subscribe("projects-updated", listener),
};
