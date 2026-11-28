export const desktopSchema = `
CREATE TABLE desktop_widgets (
 id TEXT PRIMARY KEY, widget_type TEXT NOT NULL CHECK(widget_type IN ('project','overall','notes')),
 config_json TEXT NOT NULL CHECK(json_valid(config_json)), placement_json TEXT NOT NULL CHECK(json_valid(placement_json)),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
ALTER TABLE settings ADD COLUMN desktop_mode INTEGER NOT NULL DEFAULT 0 CHECK(desktop_mode IN (0,1));
`;
export const schema = `
CREATE TABLE projects (
 id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(trim(name)) > 0),
 folder_path TEXT NOT NULL, path_key TEXT NOT NULL UNIQUE, discovery_root TEXT NOT NULL, relative_folder TEXT NOT NULL,
 stack TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Planning' CHECK(status IN ('Planning','Active','Blocked','Done')),
 notes TEXT NOT NULL DEFAULT '', pinned_task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
 progress_override REAL CHECK(progress_override BETWEEN 0 AND 100), dev_server_command TEXT NOT NULL DEFAULT '',
 is_missing INTEGER NOT NULL DEFAULT 0 CHECK(is_missing IN (0,1)), last_seen_at TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE tasks (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(length(trim(title)) > 0), notes TEXT NOT NULL DEFAULT '',
 done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)), priority TEXT CHECK(priority IN ('low','med','high')),
 due_date TEXT, sort_order INTEGER NOT NULL CHECK(sort_order >= 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE dashboards (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_order INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE widgets (
 id TEXT PRIMARY KEY, dashboard_id TEXT NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
 widget_type TEXT NOT NULL CHECK(widget_type IN ('overall','status','project','next','due','blocked','quick-add','recent','launcher','notes')),
 x INTEGER NOT NULL CHECK(x >= 0), y INTEGER NOT NULL CHECK(y >= 0),
 width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 12 AND x + width <= 12), height INTEGER NOT NULL CHECK(height BETWEEN 2 AND 30),
 config_json TEXT NOT NULL CHECK(json_valid(config_json)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE settings (
 id INTEGER PRIMARY KEY CHECK(id = 1), projects_folder TEXT, editor_command TEXT NOT NULL DEFAULT 'code',
 theme TEXT NOT NULL DEFAULT 'dark' CHECK(theme IN ('light','dark')),
 default_sort TEXT NOT NULL DEFAULT 'name' CHECK(default_sort IN ('name','updated','progress')),
 active_dashboard_id TEXT REFERENCES dashboards(id) ON DELETE SET NULL, updated_at TEXT NOT NULL,
 colors_json TEXT NOT NULL DEFAULT '{"dark":{},"light":{}}' CHECK(json_valid(colors_json))
);
CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
CREATE INDEX tasks_project_order ON tasks(project_id, sort_order);
CREATE INDEX tasks_due ON tasks(due_date) WHERE done = 0;
CREATE INDEX projects_status ON projects(status);
CREATE INDEX projects_updated ON projects(updated_at DESC);
CREATE INDEX widgets_dashboard ON widgets(dashboard_id);
CREATE TRIGGER pin_belongs_to_project BEFORE UPDATE OF pinned_task_id ON projects
 WHEN NEW.pinned_task_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks WHERE id = NEW.pinned_task_id AND project_id = NEW.id)
 BEGIN SELECT RAISE(ABORT, 'Pinned task must belong to this project'); END;
${desktopSchema}
PRAGMA user_version = 3;
`;
