import { createContext, useContext } from "react";
import type { ServerState, Snapshot } from "../../shared/types";
export interface AppContextValue {
  data: Snapshot;
  servers: ServerState[];
  run: (fn: () => Promise<unknown>, success?: string) => Promise<boolean>;
  openProject: (id: string) => void;
}
export const AppContext = createContext<AppContextValue>(null!);
export const useApp = () => useContext(AppContext);
