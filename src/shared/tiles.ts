import type { Status, ThemeColors } from "./types";
export const tileTypes = ["clock", "overall", "projects", "next"] as const;
export type TileType = (typeof tileTypes)[number];
export interface Tile {
  id: string;
  type: TileType;
  cols: number;
  rows: number;
  col: number;
  row: number;
  displayId: string;
  colors?: ThemeColors;
  opaque?: boolean;
}
export interface TileDisplay {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface TileFile {
  version: 1;
  startOnLogin: boolean;
  tiles: Tile[];
}
export interface TileState extends TileFile {
  editing: boolean;
  displays: TileDisplay[];
  parked: string[];
  notices: string[];
  theme: "light" | "dark";
  colors: ThemeColors;
}
export interface TileProjects {
  overall: number | null;
  projects: {
    id: string;
    name: string;
    status: Status;
    progress: number | null;
    nextStep: string | null;
    missing: boolean;
  }[];
}
export type TileEdge =
  "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export interface TilesAPI {
  state(): Promise<TileState>;
  projects(): Promise<TileProjects>;
  openPicker(id?: string): Promise<void>;
  save(value: {
    id?: string;
    type: TileType;
    cols: number;
    rows: number;
    displayId: string;
    colors?: ThemeColors;
    opaque?: boolean;
  }): Promise<void>;
  remove(id: string): Promise<void>;
  edit(value: boolean): Promise<void>;
  gesture(
    id: string,
    phase: "start" | "preview" | "commit" | "cancel",
    edge?: TileEdge,
  ): Promise<void>;
  nudge(id: string, x: number, y: number, resize: boolean): Promise<void>;
  autostart(value: boolean): Promise<void>;
  dashboard(): Promise<void>;
  quit(): Promise<void>;
  onState(listener: (state: TileState) => void): () => void;
  onProjects(listener: () => void): () => void;
}
declare global {
  interface Window {
    tiles: TilesAPI;
  }
}
