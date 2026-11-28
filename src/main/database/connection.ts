import Database from "./sqlite";
import type { SQLInputValue } from "node:sqlite";
import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { schema, desktopSchema } from "./schema";
import type {
  Dashboard,
  ExportData,
  Project,
  Settings,
  Snapshot,
  Task,
  Widget,
  WidgetType,
  DesktopPlacement,
  DesktopItem,
  DesktopWidgetType,
} from "../../shared/types";
import { MAX_DESKTOP_WIDGETS } from "../../shared/types";
import {
  exportSchema,
  projectPatch,
  settingsPatch,
  taskPatch,
  widgetSchema,
  widgetConfigPatch,
  desktopPlacementSchema,
  colorSettingsSchema,
  desktopItemSchema,
  desktopSizeSchema,
} from "../../shared/validation";
import type { ScanResult } from "../../shared/types";

export const pathKey = (value: string, platform = process.platform) => {
  const p =
    platform === "win32" ? path.win32.resolve(value) : path.resolve(value);
  return platform === "win32" ? p.toLocaleLowerCase("en-US") : p;
};
const now = () => new Date().toISOString();
const uid = () => randomUUID();
const boolRows = <T>(rows: unknown[], field: string) =>
  rows.map((row) => ({
    ...(row as object),
    [field]: Boolean((row as Record<string, unknown>)[field]),
  })) as T[];

export class Store {
  private constructor(
    public db: Database,
    readonly folder: string,
  ) {}
  static async open(folder: string) {
    mkdirSync(path.join(folder, "data"), { recursive: true });
    const filename = path.join(folder, "data", "dashp.sqlite3");
    const existed = existsSync(filename);
    const db = new Database(filename);
    const store = new Store(db, folder);
    try {
      if (db.pragma("quick_check", { simple: true }) !== "ok")
        throw new Error(
          "Database integrity check failed. The original file has been preserved.",
        );
      const version = db.pragma("user_version", { simple: true }) as number;
      if (version > 3)
        throw new Error(
          "This database belongs to a newer dashP version. Install that version to open it.",
        );
      if (version < 1) {
        if (existed) await store.backup("migration");
        db.transaction(() => {
          db.exec(schema);
          db.prepare("INSERT INTO schema_migrations VALUES (3, ?, ?)").run(
            "Initial schema",
            now(),
          );
          const board = store.insertDashboard("My dashboard", 0);
          db.prepare(
            "INSERT INTO settings (id, active_dashboard_id, updated_at) VALUES (1, ?, ?)",
          ).run(board.id, now());
          store.resetLayout(board.id);
        })();
      } else if (version < 3) {
        await store.backup("migration");
        db.transaction(() => {
          if (version === 1) {
            db.exec(
              `ALTER TABLE settings ADD COLUMN colors_json TEXT NOT NULL DEFAULT '{"dark":{},"light":{}}' CHECK(json_valid(colors_json)); PRAGMA user_version = 2;`,
            );
            db.prepare("INSERT INTO schema_migrations VALUES (2, ?, ?)").run(
              "Custom colors",
              now(),
            );
          }
          db.exec(desktopSchema);
          db.prepare("INSERT INTO schema_migrations VALUES (3, ?, ?)").run(
            "Standalone desktop widgets",
            now(),
          );
          db.pragma("user_version = 3");
        })();
      }
      db.pragma("foreign_keys = ON");
      db.pragma("journal_mode = WAL");
      db.pragma("busy_timeout = 5000");
      return store;
    } catch (e) {
      db.close();
      throw e;
    }
  }
  close() {
    this.db.close();
  }
  async backup(reason: string) {
    const dir = path.join(this.folder, "backups");
    mkdirSync(dir, { recursive: true });
    const filename = path.join(
      dir,
      `${now().replace(/[:.]/g, "-")}-${reason}-${uid().slice(0, 8)}.sqlite3`,
    );
    await this.db.backup(filename);
    return filename;
  }
  snapshot(): Snapshot {
    const { colors_json, ...settings } = this.db
      .prepare("SELECT * FROM settings WHERE id = 1")
      .get() as Record<string, unknown>;
    return {
      projects: boolRows<Project>(
        this.db
          .prepare("SELECT * FROM projects ORDER BY name COLLATE NOCASE")
          .all(),
        "is_missing",
      ),
      tasks: boolRows<Task>(
        this.db
          .prepare("SELECT * FROM tasks ORDER BY sort_order, created_at, id")
          .all(),
        "done",
      ),
      dashboards: this.db
        .prepare("SELECT * FROM dashboards ORDER BY sort_order, created_at")
        .all() as unknown as Dashboard[],
      widgets: this.db
        .prepare("SELECT * FROM widgets ORDER BY y, x")
        .all()
        .map((row) => {
          const { config_json, ...rest } = row as Record<string, unknown>;
          return {
            ...rest,
            config: JSON.parse(config_json as string),
          } as unknown as Widget;
        }),
      desktop_widgets: this.db
        .prepare("SELECT * FROM desktop_widgets ORDER BY created_at, id")
        .all()
        .map((row) => {
          const { config_json, placement_json, ...rest } = row as Record<
            string,
            unknown
          >;
          return desktopItemSchema.parse({
            ...rest,
            config: JSON.parse(config_json as string),
            placement: JSON.parse(placement_json as string),
          });
        }),
      settings: {
        ...settings,
        desktop_mode: Boolean(settings.desktop_mode),
        colors: colorSettingsSchema.parse(JSON.parse(colors_json as string)),
      } as unknown as Settings,
    };
  }
  getProject(id: string) {
    const p = this.snapshot().projects.find((p) => p.id === id);
    if (!p) throw new Error("Project not found");
    return p;
  }
  updateSettings(input: unknown) {
    const patch = settingsPatch.parse(input);
    if (
      patch.active_dashboard_id &&
      !this.db
        .prepare("SELECT id FROM dashboards WHERE id = ?")
        .get(patch.active_dashboard_id)
    )
      throw new Error("Dashboard not found");
    this.db.transaction(() => {
      if (
        patch.projects_folder &&
        this.snapshot().settings.projects_folder !== patch.projects_folder
      ) {
        this.db
          .prepare("UPDATE projects SET is_missing = 1, updated_at = ?")
          .run(now());
      }
      const { colors, ...columns } = patch;
      this.update("settings", "1", {
        ...columns,
        ...(colors ? { colors_json: JSON.stringify(colors) } : {}),
        updated_at: now(),
      });
    })();
  }
  private update(
    table: "settings" | "projects" | "tasks",
    id: string,
    patch: Record<string, unknown>,
  ) {
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    const result = this.db
      .prepare(
        `UPDATE ${table} SET ${entries.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`,
      )
      .run(
        ...entries.map(
          ([, v]) => (typeof v === "boolean" ? Number(v) : v) as SQLInputValue,
        ),
        id,
      );
    if (!result.changes) throw new Error("Record not found");
  }
  updateProject(id: string, input: unknown) {
    const patch = projectPatch.parse(input);
    this.getProject(id);
    if (
      patch.pinned_task_id &&
      !this.db
        .prepare("SELECT id FROM tasks WHERE id = ? AND project_id = ?")
        .get(patch.pinned_task_id, id)
    )
      throw new Error("Pinned task must belong to this project");
    this.update("projects", id, { ...patch, updated_at: now() });
  }
  addTask(projectId: string, title: string) {
    this.getProject(projectId);
    const task: Task = {
      id: uid(),
      project_id: projectId,
      title: taskPatch.parse({ title }).title!,
      notes: "",
      done: false,
      priority: null,
      due_date: null,
      sort_order: (
        this.db
          .prepare(
            "SELECT coalesce(max(sort_order), -1) + 1 AS n FROM tasks WHERE project_id = ?",
          )
          .get(projectId) as { n: number }
      ).n,
      created_at: now(),
      updated_at: now(),
    };
    this.db.transaction(() => {
      this.insertTask(task);
      this.touch(projectId);
    })();
    return task;
  }
  private touch(id: string) {
    this.db
      .prepare("UPDATE projects SET updated_at = ? WHERE id = ?")
      .run(now(), id);
  }
  updateTask(id: string, input: unknown) {
    const patch = taskPatch.parse(input);
    const task = this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as
      Task | undefined;
    if (!task) throw new Error("Task not found");
    this.db.transaction(() => {
      this.update("tasks", id, { ...patch, updated_at: now() });
      this.touch(task.project_id);
    })();
  }
  deleteTask(id: string) {
    const task = this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as
      Task | undefined;
    if (!task) throw new Error("Task not found");
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
      this.touch(task.project_id);
    })();
  }
  reorderTasks(projectId: string, ids: string[]) {
    const own = this.snapshot().tasks.filter((t) => t.project_id === projectId);
    if (
      new Set(ids).size !== ids.length ||
      own.length !== ids.length ||
      own.some((t) => !ids.includes(t.id))
    )
      throw new Error("The task order is out of date. Please try again.");
    this.db.transaction(() => {
      ids.forEach((id, i) =>
        this.db
          .prepare(
            "UPDATE tasks SET sort_order = ?, updated_at = ? WHERE id = ?",
          )
          .run(i, now(), id),
      );
      this.touch(projectId);
    })();
  }
  applyScan(root: string, result: ScanResult) {
    const rootKey = pathKey(root);
    const previous = this.snapshot();
    this.db.transaction(() => {
      const seen = new Set<string>();
      for (const found of result.projects) {
        const key = pathKey(found.folder_path);
        seen.add(key);
        const existing = previous.projects.find((p) => p.path_key === key);
        if (existing) {
          this.db
            .prepare(
              "UPDATE projects SET stack = ?, is_missing = 0, last_seen_at = ?, discovery_root = ?, updated_at = ? WHERE id = ?",
            )
            .run(
              found.stack,
              now(),
              rootKey,
              existing.is_missing || existing.stack !== found.stack
                ? now()
                : existing.updated_at,
              existing.id,
            );
        } else {
          this.insertProject({
            id: uid(),
            ...found,
            path_key: key,
            discovery_root: rootKey,
            status: "Planning",
            notes: "",
            pinned_task_id: null,
            progress_override: null,
            dev_server_command: "",
            is_missing: false,
            last_seen_at: now(),
            created_at: now(),
            updated_at: now(),
          });
        }
      }
      if (result.complete)
        for (const p of previous.projects) {
          if (
            pathKey(p.discovery_root) === rootKey &&
            !seen.has(p.path_key) &&
            !p.is_missing
          )
            this.db
              .prepare(
                "UPDATE projects SET is_missing = 1, updated_at = ? WHERE id = ?",
              )
              .run(now(), p.id);
        }
      if (!previous.projects.length && result.projects.length) {
        const defaults = [
          ["overall", 0, 0],
          ["status", 4, 0],
          ["next", 8, 0],
          ["due", 0, 5],
        ];
        for (const b of previous.dashboards) {
          const widgets = previous.widgets.filter(
            (w) => w.dashboard_id === b.id,
          );
          const untouched =
            widgets.length === 4 &&
            widgets.every(
              (w) =>
                defaults.some(
                  ([type, x, y]) =>
                    w.widget_type === type &&
                    w.x === x &&
                    w.y === y &&
                    w.width === 4 &&
                    w.height === 5,
                ) &&
                Object.entries(w.config).every(
                  ([key, value]) => key === "count" && value === 6,
                ),
            );
          if (untouched) this.resetLayout(b.id);
        }
      }
    })();
  }
  private insertDashboard(name: string, order: number): Dashboard {
    const b = {
      id: uid(),
      name,
      sort_order: order,
      created_at: now(),
      updated_at: now(),
    };
    this.db
      .prepare(
        "INSERT INTO dashboards VALUES (@id, @name, @sort_order, @created_at, @updated_at)",
      )
      .run(b);
    return b;
  }
  addDashboard(name: string) {
    if (!name.trim() || name.length > 100)
      throw new Error("Dashboard name must be between 1 and 100 characters");
    this.db.transaction(() => {
      const b = this.insertDashboard(
        name.trim(),
        this.snapshot().dashboards.length,
      );
      this.resetLayout(b.id);
      this.updateSettings({ active_dashboard_id: b.id });
    })();
  }
  saveLayout(dashboardId: string, input: unknown[]) {
    if (input.length > 100)
      throw new Error("A dashboard can contain at most 100 widgets");
    if (!this.snapshot().dashboards.some((d) => d.id === dashboardId))
      throw new Error("Dashboard not found");
    const widgets = input.map((w) => widgetSchema.parse(w));
    if (
      new Set(widgets.map((w) => w.id)).size !== widgets.length ||
      widgets.some((w) => w.dashboard_id !== dashboardId)
    )
      throw new Error("Invalid widget IDs");
    const snapshot = this.snapshot();
    for (const w of widgets) {
      if (snapshot.desktop_widgets.some((item) => item.id === w.id))
        throw new Error("Widget ID already used on desktop");
      if (
        w.config.projectId &&
        !snapshot.projects.some((p) => p.id === w.config.projectId)
      )
        throw new Error("Widget project not found");
      if (
        snapshot.widgets.some(
          (old) => old.id === w.id && old.dashboard_id !== dashboardId,
        )
      )
        throw new Error("Widget belongs to another dashboard");
    }
    this.db.transaction(() => {
      this.db
        .prepare("DELETE FROM widgets WHERE dashboard_id = ?")
        .run(dashboardId);
      widgets.forEach((w) => {
        // Layout changes must not overwrite content edited in another window.
        const existing = snapshot.widgets.find((old) => old.id === w.id);
        const { desktop: ignored, ...config } = w.config;
        this.insertWidget({
          ...w,
          config: existing?.config ?? config,
          updated_at: now(),
        });
      });
      this.db
        .prepare("UPDATE dashboards SET updated_at = ? WHERE id = ?")
        .run(now(), dashboardId);
    })();
  }
  getWidget(id: string) {
    const widget = this.snapshot().widgets.find((w) => w.id === id);
    if (!widget) throw new Error("Widget not found");
    return widget;
  }
  desktopCount() {
    const data = this.snapshot();
    return (
      data.desktop_widgets.length +
      data.widgets.filter((widget) => widget.config.desktop).length
    );
  }
  addDesktopWidget(
    type: DesktopWidgetType,
    input: unknown,
    placement: DesktopPlacement,
  ) {
    if (this.desktopCount() >= MAX_DESKTOP_WIDGETS)
      throw new Error(
        `Keep up to ${MAX_DESKTOP_WIDGETS} desktop widgets open at a time.`,
      );
    const config = widgetConfigPatch.parse(input);
    if (config.projectId) this.getProject(config.projectId);
    const item = desktopItemSchema.parse({
      id: uid(),
      widget_type: type,
      config,
      placement,
      created_at: now(),
      updated_at: now(),
    });
    this.insertDesktopWidget(item);
    return item;
  }
  getDesktopTarget(id: string) {
    const data = this.snapshot();
    const item = data.desktop_widgets.find((widget) => widget.id === id);
    if (item)
      return { ...item, config: { ...item.config, desktop: item.placement } };
    return this.getWidget(id);
  }
  updateDesktopWidget(id: string, input: unknown, size?: unknown) {
    const item = this.snapshot().desktop_widgets.find((item) => item.id === id);
    if (!item) throw new Error("Desktop widget not found");
    const config = { ...item.config, ...widgetConfigPatch.parse(input) };
    if (config.projectId) this.getProject(config.projectId);
    this.insertDesktopWidget(
      desktopItemSchema.parse({
        ...item,
        config,
        placement:
          size === undefined
            ? item.placement
            : { ...item.placement, ...desktopSizeSchema.parse(size) },
        updated_at: now(),
      }),
      true,
    );
  }
  private insertDesktopWidget(item: DesktopItem, upsert = false) {
    const { config, placement, ...columns } = item;
    this.db
      .prepare(
        `INSERT INTO desktop_widgets VALUES (@id,@widget_type,@config_json,@placement_json,@created_at,@updated_at) ${upsert ? "ON CONFLICT(id) DO UPDATE SET widget_type=excluded.widget_type, config_json=excluded.config_json, placement_json=excluded.placement_json, updated_at=excluded.updated_at" : ""}`,
      )
      .run({
        ...columns,
        config_json: JSON.stringify(config),
        placement_json: JSON.stringify(placement),
      });
  }
  setDesktopPlacement(id: string, value: DesktopPlacement | null) {
    const standalone = this.snapshot().desktop_widgets.find(
      (item) => item.id === id,
    );
    if (standalone) {
      if (value)
        this.insertDesktopWidget(
          {
            ...standalone,
            placement: desktopPlacementSchema.parse(value),
            updated_at: now(),
          },
          true,
        );
      else this.db.prepare("DELETE FROM desktop_widgets WHERE id = ?").run(id);
      return;
    }
    const widget = this.getWidget(id);
    if (
      value &&
      !widget.config.desktop &&
      this.desktopCount() >= MAX_DESKTOP_WIDGETS
    )
      throw new Error(
        `Keep up to ${MAX_DESKTOP_WIDGETS} desktop widgets open at a time.`,
      );
    const { desktop, ...rest } = widget.config;
    const config = value
      ? { ...rest, desktop: desktopPlacementSchema.parse(value) }
      : rest;
    this.db
      .prepare(
        "UPDATE widgets SET config_json = ?, updated_at = ? WHERE id = ?",
      )
      .run(JSON.stringify(config), now(), id);
  }
  updateWidgetConfig(id: string, input: unknown) {
    const widget = this.getWidget(id);
    const patch = widgetConfigPatch.parse(input);
    if (
      patch.projectId &&
      !this.snapshot().projects.some((p) => p.id === patch.projectId)
    )
      throw new Error("Widget project not found");
    this.db
      .prepare(
        "UPDATE widgets SET config_json = ?, updated_at = ? WHERE id = ?",
      )
      .run(JSON.stringify({ ...widget.config, ...patch }), now(), id);
  }
  resetLayout(dashboardId: string) {
    const projectIds = this.snapshot()
      .projects.filter((p) => !p.is_missing)
      .slice(0, 3)
      .map((p) => p.id);
    const specs: [WidgetType, number, number, number, number, object][] = [
      ["overall", 0, 0, 4, 5, {}],
      ["status", 4, 0, 4, 5, {}],
      ["next", 8, 0, 4, 5, { count: 6 }],
      ["due", 0, 5, 4, 5, { count: 6 }],
      ...projectIds.map(
        (id, i) =>
          [
            "project",
            4 + (i % 2) * 4,
            5 + Math.floor(i / 2) * 7,
            4,
            7,
            { projectId: id },
          ] as [WidgetType, number, number, number, number, object],
      ),
    ];
    this.saveLayout(
      dashboardId,
      specs.map(([widget_type, x, y, width, height, config]) => ({
        id: uid(),
        dashboard_id: dashboardId,
        widget_type,
        x,
        y,
        width,
        height,
        config,
        created_at: now(),
        updated_at: now(),
      })),
    );
  }
  exportData(): ExportData {
    return {
      format: "dashP",
      version: 1,
      exported_at: now(),
      ...this.snapshot(),
    };
  }
  validateImport(input: unknown): ExportData {
    const value = exportSchema.parse(input);
    for (const rows of [
      value.projects,
      value.tasks,
      value.dashboards,
      value.widgets,
      value.desktop_widgets,
    ])
      if (new Set(rows.map((r) => r.id)).size !== rows.length)
        throw new Error("Import contains duplicate IDs");
    if (
      new Set(value.projects.map((p) => p.path_key)).size !==
      value.projects.length
    )
      throw new Error("Import contains duplicate project paths");
    const projects = new Map(value.projects.map((p) => [p.id, p]));
    const tasks = new Map(value.tasks.map((t) => [t.id, t]));
    const boards = new Set(value.dashboards.map((b) => b.id));
    const widgetIds = new Set(value.widgets.map((widget) => widget.id));
    for (const item of value.desktop_widgets) {
      if (widgetIds.has(item.id))
        throw new Error(
          "Desktop and dashboard widgets must have different IDs",
        );
      if (item.config.projectId && !projects.has(item.config.projectId))
        throw new Error("Desktop widget project not found");
    }
    for (const p of value.projects) {
      if (
        p.relative_folder === "." ||
        p.relative_folder === ".." ||
        /[\\/\0]/.test(p.relative_folder)
      )
        throw new Error("Invalid relative project folder");
      if (p.pinned_task_id && tasks.get(p.pinned_task_id)?.project_id !== p.id)
        throw new Error("Invalid pinned task");
    }
    for (const t of value.tasks)
      if (!projects.has(t.project_id))
        throw new Error("Task references an unknown project");
    for (const w of value.widgets)
      if (
        !boards.has(w.dashboard_id) ||
        (w.config.projectId && !projects.has(w.config.projectId))
      )
        throw new Error("Invalid widget reference");
    if (
      value.settings.active_dashboard_id &&
      !boards.has(value.settings.active_dashboard_id)
    )
      throw new Error("Invalid active dashboard");
    if (
      value.widgets.filter((w) => w.config.desktop).length +
        value.desktop_widgets.length >
      MAX_DESKTOP_WIDGETS
    )
      throw new Error(
        `An import can contain at most ${MAX_DESKTOP_WIDGETS} desktop widgets`,
      );
    for (const board of value.dashboards) {
      if (value.widgets.filter((w) => w.dashboard_id === board.id).length > 100)
        throw new Error("A dashboard can contain at most 100 widgets");
    }
    return value;
  }
  async importData(input: unknown, mode: "merge" | "replace", root?: string) {
    const data = this.validateImport(input);
    if (!["merge", "replace"].includes(mode))
      throw new Error("Invalid import mode");
    await this.backup("import");
    this.db.transaction(() => {
      let current = this.snapshot();
      if (mode === "replace") {
        this.db.prepare("UPDATE projects SET pinned_task_id = NULL").run();
        this.db.exec(
          "DELETE FROM tasks; DELETE FROM projects; DELETE FROM widgets; DELETE FROM desktop_widgets; DELETE FROM settings; DELETE FROM dashboards;",
        );
        current = {
          ...current,
          projects: [],
          tasks: [],
          dashboards: [],
          widgets: [],
          desktop_widgets: [],
        };
      }
      const projectMap = new Map<string, string>();
      const imports: Project[] = [];
      const targetKeys = new Set<string>();
      for (const p of data.projects) {
        const folder = root
          ? path.join(root, p.relative_folder)
          : p.folder_path;
        const key = root ? pathKey(folder) : p.path_key;
        if (targetKeys.has(key))
          throw new Error(
            "Two imported projects map to the same folder. Choose a different export or import without folder mapping.",
          );
        targetKeys.add(key);
        const existing =
          current.projects.find((x) => x.id === p.id) ??
          current.projects.find((x) => x.path_key === key);
        const collision = current.projects.find(
          (x) => x.path_key === key && existing && x.id !== existing.id,
        );
        if (collision) throw new Error(`Conflicting folder for ${p.name}`);
        const targetId = existing?.id ?? p.id;
        projectMap.set(p.id, targetId);
        if (
          !existing ||
          p.updated_at > existing.updated_at ||
          (root && existing.path_key !== key)
        ) {
          const effective =
            existing && existing.updated_at >= p.updated_at ? existing : p;
          const row = {
            ...effective,
            id: targetId,
            folder_path: folder,
            path_key: key,
            discovery_root: root ? pathKey(root) : p.discovery_root,
            pinned_task_id: null,
            is_missing: true,
          };
          this.upsertProject(row);
          imports.push({ ...row, pinned_task_id: effective.pinned_task_id });
        }
      }
      for (const t of data.tasks) {
        const projectId = projectMap.get(t.project_id)!;
        const existing = current.tasks.find((x) => x.id === t.id);
        if (existing && existing.project_id !== projectId)
          throw new Error("A task ID is already used by a different project");
        if (!existing || t.updated_at > existing.updated_at) {
          this.insertTask({ ...t, project_id: projectId }, true);
          this.touch(projectId);
        }
      }
      for (const p of imports)
        if (p.pinned_task_id)
          this.db
            .prepare("UPDATE projects SET pinned_task_id = ? WHERE id = ?")
            .run(p.pinned_task_id, p.id);
      for (const b of data.dashboards) {
        const existing = current.dashboards.find((x) => x.id === b.id);
        if (!existing || b.updated_at > existing.updated_at)
          this.db
            .prepare(
              "INSERT INTO dashboards VALUES (@id,@name,@sort_order,@created_at,@updated_at) ON CONFLICT(id) DO UPDATE SET name=excluded.name, sort_order=excluded.sort_order, updated_at=excluded.updated_at",
            )
            .run({ ...b });
      }
      for (const w of data.widgets) {
        if (current.desktop_widgets.some((item) => item.id === w.id))
          throw new Error("Widget ID already used on desktop");
        const existing = current.widgets.find((x) => x.id === w.id);
        if (!existing || w.updated_at > existing.updated_at)
          this.insertWidget(
            {
              ...w,
              config: {
                ...w.config,
                ...(w.config.projectId
                  ? { projectId: projectMap.get(w.config.projectId) }
                  : {}),
              },
            },
            true,
          );
      }
      for (const item of data.desktop_widgets) {
        if (current.widgets.some((widget) => widget.id === item.id))
          throw new Error("Widget ID already used on dashboard");
        const existing = current.desktop_widgets.find(
          (old) => old.id === item.id,
        );
        if (!existing || item.updated_at > existing.updated_at)
          this.insertDesktopWidget(
            {
              ...item,
              config: {
                ...item.config,
                ...(item.config.projectId
                  ? { projectId: projectMap.get(item.config.projectId)! }
                  : {}),
              },
            },
            true,
          );
      }
      if (mode === "replace") {
        const s = {
          ...data.settings,
          projects_folder: root ?? data.settings.projects_folder,
        };
        const { colors, ...columns } = s;
        this.db
          .prepare(
            "INSERT INTO settings (id,projects_folder,editor_command,theme,default_sort,active_dashboard_id,updated_at,colors_json,desktop_mode) VALUES (@id,@projects_folder,@editor_command,@theme,@default_sort,@active_dashboard_id,@updated_at,@colors_json,@desktop_mode)",
          )
          .run({
            ...columns,
            desktop_mode: Number(columns.desktop_mode),
            colors_json: JSON.stringify(colors),
          });
      } else if (root) this.updateSettings({ projects_folder: root });
      if ((this.db.pragma("foreign_key_check") as unknown[]).length)
        throw new Error("Import failed its relationship check");
      const totals = this.db
        .prepare(
          "SELECT dashboard_id FROM widgets GROUP BY dashboard_id HAVING count(*) > 100",
        )
        .all();
      if (totals.length)
        throw new Error(
          "Merging would exceed the limit of 100 widgets per dashboard",
        );
      if (this.desktopCount() > MAX_DESKTOP_WIDGETS)
        throw new Error(
          `Merging would exceed ${MAX_DESKTOP_WIDGETS} desktop widgets`,
        );
    })();
  }
  private insertProject(p: Project) {
    this.upsertProject(p);
  }
  private upsertProject(p: Project) {
    this.db
      .prepare(
        `INSERT INTO projects VALUES (@id,@name,@folder_path,@path_key,@discovery_root,@relative_folder,@stack,@status,@notes,@pinned_task_id,@progress_override,@dev_server_command,@is_missing,@last_seen_at,@created_at,@updated_at)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, folder_path=excluded.folder_path, path_key=excluded.path_key, discovery_root=excluded.discovery_root, relative_folder=excluded.relative_folder, stack=excluded.stack, status=excluded.status, notes=excluded.notes, pinned_task_id=excluded.pinned_task_id, progress_override=excluded.progress_override, dev_server_command=excluded.dev_server_command, is_missing=excluded.is_missing, last_seen_at=excluded.last_seen_at, updated_at=excluded.updated_at`,
      )
      .run({ ...p, is_missing: Number(p.is_missing) });
  }
  private insertTask(t: Task, upsert = false) {
    this.db
      .prepare(
        `INSERT INTO tasks VALUES (@id,@project_id,@title,@notes,@done,@priority,@due_date,@sort_order,@created_at,@updated_at) ${upsert ? "ON CONFLICT(id) DO UPDATE SET title=excluded.title, notes=excluded.notes, done=excluded.done, priority=excluded.priority, due_date=excluded.due_date, sort_order=excluded.sort_order, updated_at=excluded.updated_at" : ""}`,
      )
      .run({ ...t, done: Number(t.done) });
  }
  private insertWidget(w: Widget, upsert = false) {
    const { config, ...columns } = w;
    this.db
      .prepare(
        `INSERT INTO widgets VALUES (@id,@dashboard_id,@widget_type,@x,@y,@width,@height,@config_json,@created_at,@updated_at) ${upsert ? "ON CONFLICT(id) DO UPDATE SET dashboard_id=excluded.dashboard_id, widget_type=excluded.widget_type, x=excluded.x, y=excluded.y, width=excluded.width, height=excluded.height, config_json=excluded.config_json, updated_at=excluded.updated_at" : ""}`,
      )
      .run({ ...columns, config_json: JSON.stringify(config) });
  }
}
