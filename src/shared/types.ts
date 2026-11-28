export const statuses = ["Planning", "Active", "Blocked", "Done"] as const;
export type Status = (typeof statuses)[number];
export const widgetTypes = [
  "overall",
  "status",
  "project",
  "next",
  "due",
  "blocked",
  "quick-add",
  "recent",
  "launcher",
  "notes",
] as const;
export type WidgetType = (typeof widgetTypes)[number];
export interface Project {
  id: string;
  name: string;
  folder_path: string;
  path_key: string;
  discovery_root: string;
  relative_folder: string;
  stack: string;
  status: Status;
  notes: string;
  pinned_task_id: string | null;
  progress_override: number | null;
  dev_server_command: string;
  is_missing: boolean;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}
export interface Task {
  id: string;
  project_id: string;
  title: string;
  notes: string;
  done: boolean;
  priority: "low" | "med" | "high" | null;
  due_date: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}
export interface Dashboard {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}
export interface WidgetConfig {
  projectId?: string;
  count?: number;
  text?: string;
  colors?: ThemeColors;
  desktop?: DesktopPlacement;
}
export const desktopWidgetTypes = ["project", "overall", "notes"] as const;
export type DesktopWidgetType = (typeof desktopWidgetTypes)[number];
export interface DesktopItem {
  id: string;
  widget_type: DesktopWidgetType;
  config: Omit<WidgetConfig, "desktop">;
  placement: DesktopPlacement;
  created_at: string;
  updated_at: string;
}
export interface DesktopPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  alwaysOnTop: boolean;
}
export interface DesktopCapabilities {
  positioning: boolean;
  alwaysOnTop: boolean;
}
export type DesktopSize = Pick<DesktopPlacement, "width" | "height">;
export const MAX_DESKTOP_WIDGETS = 12;
export interface Widget {
  id: string;
  dashboard_id: string;
  widget_type: WidgetType;
  x: number;
  y: number;
  width: number;
  height: number;
  config: WidgetConfig;
  created_at: string;
  updated_at: string;
}
export interface Settings {
  id: 1;
  projects_folder: string | null;
  editor_command: string;
  theme: "light" | "dark";
  colors: ColorSettings;
  desktop_mode: boolean;
  default_sort: "name" | "updated" | "progress";
  active_dashboard_id: string | null;
  updated_at: string;
}
export interface Snapshot {
  projects: Project[];
  tasks: Task[];
  dashboards: Dashboard[];
  widgets: Widget[];
  desktop_widgets: DesktopItem[];
  settings: Settings;
}
export interface ThemeColors {
  accent?: string;
  background?: string;
}
export interface ColorSettings {
  dark: ThemeColors;
  light: ThemeColors;
}
export interface ExportData extends Snapshot {
  format: "dashP";
  version: 1;
  exported_at: string;
}
export interface ScanResult {
  projects: {
    name: string;
    folder_path: string;
    stack: string;
    relative_folder: string;
  }[];
  warnings: string[];
  complete: boolean;
}
export interface ServerState {
  projectId: string;
  running: boolean;
  log: string;
}
export interface ImportPreview {
  token: string;
  projects: number;
  tasks: number;
  conflicts: number;
  sourceFolder: string | null;
}
export interface DesktopAPI {
  platform: string;
  plasmaStatus(): Promise<{ supported: boolean; installed: boolean }>;
  addPlasmaWidget(): Promise<{ added: boolean; message: string }>;
  snapshot(): Promise<Snapshot>;
  chooseFolder(): Promise<string | null>;
  rescan(): Promise<{ warnings: string[] }>;
  updateSettings(value: Partial<Settings>): Promise<void>;
  updateProject(id: string, value: Partial<Project>): Promise<void>;
  addTask(projectId: string, title: string): Promise<void>;
  updateTask(id: string, value: Partial<Task>): Promise<void>;
  deleteTask(id: string): Promise<void>;
  reorderTasks(projectId: string, ids: string[]): Promise<void>;
  saveLayout(dashboardId: string, widgets: Widget[]): Promise<void>;
  resetLayout(dashboardId: string): Promise<void>;
  addDashboard(name: string): Promise<void>;
  exportData(): Promise<boolean>;
  previewImport(): Promise<ImportPreview | null>;
  importData(
    token: string,
    mode: "merge" | "replace",
    root?: string,
  ): Promise<void>;
  openEditor(projectId: string): Promise<void>;
  startServer(projectId: string): Promise<void>;
  stopServer(projectId: string): Promise<void>;
  servers(): Promise<ServerState[]>;
  pinWidget(id: string): Promise<void>;
  addDesktopWidget(
    type: DesktopWidgetType,
    config: Omit<WidgetConfig, "desktop">,
  ): Promise<string>;
  updateDesktopWidget(
    id: string,
    config: Omit<WidgetConfig, "desktop">,
    size?: DesktopSize,
  ): Promise<void>;
  showDesktop(): Promise<void>;
  unpinWidget(id: string): Promise<void>;
  setWidgetAlwaysOnTop(id: string, value: boolean): Promise<void>;
  updateWidgetConfig(
    id: string,
    config: Omit<WidgetConfig, "desktop">,
  ): Promise<void>;
  desktopCapabilities(): Promise<DesktopCapabilities>;
  showDashboard(projectId?: string): Promise<void>;
  quit(): Promise<void>;
  onChanged(listener: () => void): () => void;
  onScan(
    listener: (state: { running: boolean; warnings: string[] }) => void,
  ): () => void;
  onServers(listener: (states: ServerState[]) => void): () => void;
  onNavigate(listener: (projectId: string | null) => void): () => void;
}
declare global {
  interface Window {
    dashp: DesktopAPI;
  }
}
