import { z } from "zod";
import { statuses, widgetTypes, desktopWidgetTypes } from "./types";
const id = z.string().uuid();
const time = z.iso.datetime();
const text = (max = 100000) => z.string().max(max);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === v;
  }, "Use a valid date");
export const desktopPlacementSchema = z
  .object({
    x: z.number().int().min(-100000).max(100000),
    y: z.number().int().min(-100000).max(100000),
    width: z.number().int().min(300).max(2400),
    height: z.number().int().min(240).max(1800),
    alwaysOnTop: z.boolean(),
  })
  .strict();
export const desktopSizeSchema = desktopPlacementSchema
  .pick({ width: true, height: true })
  .strict();
export const taskSchema = z
  .object({
    id,
    project_id: id,
    title: text(500).trim().min(1),
    notes: text(),
    done: z.boolean(),
    priority: z.enum(["low", "med", "high"]).nullable(),
    due_date: date.nullable(),
    sort_order: z.number().int().min(0).max(1000000),
    created_at: time,
    updated_at: time,
  })
  .strict();
export const projectSchema = z
  .object({
    id,
    name: text(500).trim().min(1),
    folder_path: text(4096).min(1),
    path_key: text(4096).min(1),
    discovery_root: text(4096),
    relative_folder: text(500).min(1),
    stack: text(100).min(1),
    status: z.enum(statuses),
    notes: text(),
    pinned_task_id: id.nullable(),
    progress_override: z.number().finite().min(0).max(100).nullable(),
    dev_server_command: text(4096),
    is_missing: z.boolean(),
    last_seen_at: time,
    created_at: time,
    updated_at: time,
  })
  .strict();
const hexColor = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Use a color like #7c9cff")
  .transform((value) => value.toLowerCase());
export const themeColorsSchema = z
  .object({ accent: hexColor.optional(), background: hexColor.optional() })
  .strict();
export const configSchema = z
  .object({
    projectId: id.optional(),
    count: z.number().int().min(1).max(100).optional(),
    text: text().optional(),
    colors: themeColorsSchema.optional(),
    desktop: desktopPlacementSchema.optional(),
  })
  .strict();
export const widgetConfigPatch = configSchema.omit({ desktop: true }).strict();
export const desktopItemSchema = z
  .object({
    id,
    widget_type: z.enum(desktopWidgetTypes),
    config: widgetConfigPatch,
    placement: desktopPlacementSchema,
    created_at: time,
    updated_at: time,
  })
  .strict()
  .refine(
    (item) => item.widget_type !== "project" || Boolean(item.config.projectId),
    "Choose a project",
  );
export const widgetSchema = z
  .object({
    id,
    dashboard_id: id,
    widget_type: z.enum(widgetTypes),
    x: z.number().int().min(0).max(11),
    y: z.number().int().min(0).max(10000),
    width: z.number().int().min(1).max(12),
    height: z.number().int().min(2).max(30),
    config: configSchema,
    created_at: time,
    updated_at: time,
  })
  .strict()
  .refine((v) => v.x + v.width <= 12, "Widget extends past the grid");
export const dashboardSchema = z
  .object({
    id,
    name: text(100).trim().min(1),
    sort_order: z.number().int().min(0),
    created_at: time,
    updated_at: time,
  })
  .strict();
export const colorSettingsSchema = z
  .object({ dark: themeColorsSchema, light: themeColorsSchema })
  .strict();
export const settingsSchema = z
  .object({
    id: z.literal(1),
    projects_folder: text(4096).min(1).nullable(),
    editor_command: text(4096).trim().min(1),
    theme: z.enum(["light", "dark"]),
    colors: colorSettingsSchema.default({ dark: {}, light: {} }),
    desktop_mode: z.boolean().default(false),
    default_sort: z.enum(["name", "updated", "progress"]),
    active_dashboard_id: id.nullable(),
    updated_at: time,
  })
  .strict();
export const exportSchema = z
  .object({
    format: z.literal("dashP"),
    version: z.literal(1),
    exported_at: time,
    projects: z.array(projectSchema).max(10000),
    tasks: z.array(taskSchema).max(100000),
    dashboards: z.array(dashboardSchema).min(1).max(100),
    widgets: z.array(widgetSchema).max(5000),
    desktop_widgets: z.array(desktopItemSchema).max(12).default([]),
    settings: settingsSchema,
  })
  .strict();
export const projectPatch = projectSchema
  .pick({
    name: true,
    status: true,
    notes: true,
    pinned_task_id: true,
    progress_override: true,
    dev_server_command: true,
  })
  .partial()
  .strict();
export const taskPatch = taskSchema
  .pick({
    title: true,
    notes: true,
    done: true,
    priority: true,
    due_date: true,
  })
  .partial()
  .strict();
export const settingsPatch = settingsSchema
  .pick({
    projects_folder: true,
    editor_command: true,
    theme: true,
    default_sort: true,
    active_dashboard_id: true,
  })
  .partial()
  .extend({
    colors: colorSettingsSchema.optional(),
    desktop_mode: z.boolean().optional(),
  })
  .strict();
export const uuidSchema = id;
