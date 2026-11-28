import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Store } from "../src/main/database/connection";
import { fitDesktopBounds } from "../src/main/desktop/bounds";
import { discover } from "../src/main/scanner/discover";
import type { DesktopPlacement } from "../src/shared/types";
import Database from "../src/main/database/sqlite";

const placement: DesktopPlacement = {
  x: -600,
  y: 100,
  width: 360,
  height: 320,
  alwaysOnTop: true,
};
async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-desktop-"));
  const store = await Store.open(dir);
  return {
    dir,
    store,
    cleanup: async () => {
      store.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
test("desktop placement persists and exports, while unpinning preserves the dashboard widget", async () => {
  const f = await fixture();
  try {
    const widget = f.store.snapshot().widgets[0];
    f.store.updateWidgetConfig(widget.id, { text: "Keep these notes" });
    f.store.setDesktopPlacement(widget.id, placement);
    const data = f.store.exportData();
    assert.deepEqual(data.widgets[0].config.desktop, placement);
    await f.store.importData(data, "replace");
    assert.deepEqual(f.store.getWidget(widget.id).config.desktop, placement);
    f.store.setDesktopPlacement(widget.id, null);
    assert.equal(f.store.getWidget(widget.id).config.desktop, undefined);
    assert.equal(f.store.getWidget(widget.id).config.text, "Keep these notes");
    assert.equal(f.store.db.pragma("user_version", { simple: true }), 3);
  } finally {
    await f.cleanup();
  }
});
test("a stale dashboard layout cannot overwrite desktop position or live widget content", async () => {
  const f = await fixture();
  try {
    const stale = f.store.snapshot();
    const widget = stale.widgets[0];
    f.store.setDesktopPlacement(widget.id, placement);
    f.store.updateWidgetConfig(widget.id, {
      text: "Edited in the floating window",
    });
    f.store.saveLayout(
      widget.dashboard_id,
      stale.widgets.map((w) => (w.id === widget.id ? { ...w, height: 6 } : w)),
    );
    assert.deepEqual(f.store.getWidget(widget.id).config.desktop, placement);
    assert.equal(
      f.store.getWidget(widget.id).config.text,
      "Edited in the floating window",
    );
    assert.equal(f.store.getWidget(widget.id).height, 6);
    assert.throws(() =>
      f.store.updateWidgetConfig(widget.id, { desktop: placement }),
    );
  } finally {
    await f.cleanup();
  }
});
test("desktop count and imported geometry are validated", async () => {
  const f = await fixture();
  try {
    const widget = f.store.snapshot().widgets[0];
    f.store.saveLayout(
      widget.dashboard_id,
      Array.from({ length: 13 }, (_, i) => ({
        ...widget,
        id: crypto.randomUUID(),
        y: i * 5,
      })),
    );
    const widgets = f.store.snapshot().widgets;
    for (const w of widgets.slice(0, 12))
      f.store.setDesktopPlacement(w.id, placement);
    assert.throws(
      () => f.store.setDesktopPlacement(widgets[12].id, placement),
      /12/,
    );
    assert.throws(() =>
      f.store.setDesktopPlacement(widgets[0].id, { ...placement, width: 0 }),
    );
    const invalid = f.store.exportData();
    invalid.widgets[0].config.desktop!.width = -5;
    assert.throws(() => f.store.validateImport(invalid));
  } finally {
    await f.cleanup();
  }
});
test("discovering the first project keeps customized and pinned widgets intact", async () => {
  const f = await fixture();
  try {
    const widget = f.store.snapshot().widgets[0];
    f.store.setDesktopPlacement(widget.id, placement);
    const root = path.join(f.dir, "projects");
    await mkdir(path.join(root, "hello"), { recursive: true });
    await writeFile(path.join(root, "hello", ".git"), "");
    f.store.applyScan(root, await discover(root));
    assert.deepEqual(f.store.getWidget(widget.id).config.desktop, placement);
  } finally {
    await f.cleanup();
  }
});
test("window restoration preserves negative monitors and recovers from disconnected displays", () => {
  const monitors = [
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: -1920, y: 0, width: 1920, height: 1080 },
  ];
  assert.deepEqual(fitDesktopBounds(placement, monitors), placement);
  assert.deepEqual(
    fitDesktopBounds({ ...placement, x: 4000, y: 4000 }, monitors),
    { ...placement, x: 1560, y: 760 },
  );
  const resized = fitDesktopBounds(
    { ...placement, x: 0, y: 0, width: 2000, height: 1800 },
    [{ x: 0, y: 0, width: 1280, height: 720 }],
  );
  assert.equal(resized.width, 1280);
  assert.equal(resized.height, 720);
});

test("standalone project widgets survive board reset, restart, and export/replace with their own colors", async () => {
  const f = await fixture();
  try {
    const root = path.join(f.dir, "projects");
    await mkdir(path.join(root, "api"), { recursive: true });
    await writeFile(path.join(root, "api", ".git"), "");
    f.store.applyScan(root, await discover(root));
    const project = f.store.snapshot().projects[0];
    f.store.addTask(project.id, "Ship it");
    const item = f.store.addDesktopWidget(
      "project",
      {
        projectId: project.id,
        colors: { accent: "#FFB48B", background: "#261913" },
      },
      placement,
    );
    f.store.updateSettings({ desktop_mode: true });
    f.store.resetLayout(f.store.snapshot().dashboards[0].id);
    assert.equal(f.store.snapshot().desktop_widgets.length, 1);
    assert.ok(
      !f.store.snapshot().widgets.some((widget) => widget.id === item.id),
    );
    const data = f.store.exportData();
    assert.equal(data.desktop_widgets[0].config.colors?.accent, "#ffb48b");
    const reopened = await Store.open(f.dir);
    try {
      assert.equal(reopened.snapshot().settings.desktop_mode, true);
      assert.deepEqual(
        reopened.snapshot().desktop_widgets,
        data.desktop_widgets,
      );
    } finally {
      reopened.close();
    }
    f.store.setDesktopPlacement(item.id, null);
    assert.equal(f.store.snapshot().desktop_widgets.length, 0);
    assert.equal(f.store.snapshot().tasks.length, 1);
    await f.store.importData(data, "replace", root);
    assert.equal(
      f.store.snapshot().desktop_widgets[0].config.projectId,
      project.id,
    );
    assert.equal(f.store.snapshot().settings.desktop_mode, true);
    assert.deepEqual(
      f.store.snapshot().desktop_widgets[0].placement,
      placement,
    );
  } finally {
    await f.cleanup();
  }
});
test("standalone widgets and dashboard pins share a limit and validate their references and colors", async () => {
  const f = await fixture();
  try {
    const widget = f.store.snapshot().widgets[0];
    f.store.setDesktopPlacement(widget.id, placement);
    for (let i = 0; i < 11; i++)
      f.store.addDesktopWidget("overall", {}, placement);
    assert.throws(() => f.store.addDesktopWidget("notes", {}, placement), /12/);
    const item = f.store.snapshot().desktop_widgets[0];
    assert.throws(() =>
      f.store.updateDesktopWidget(
        item.id,
        { text: "Should not save" },
        { width: 0, height: 420 },
      ),
    );
    assert.equal(f.store.snapshot().desktop_widgets[0].config.text, undefined);
    f.store.updateDesktopWidget(item.id, {}, { width: 420, height: 420 });
    assert.equal(f.store.snapshot().desktop_widgets[0].placement.width, 420);
    f.store.setDesktopPlacement(item.id, null);
    assert.throws(
      () => f.store.addDesktopWidget("project", {}, placement),
      /project/i,
    );
    assert.throws(
      () =>
        f.store.addDesktopWidget(
          "project",
          { projectId: crypto.randomUUID() },
          placement,
        ),
      /not found/i,
    );
    assert.throws(() =>
      f.store.updateDesktopWidget(f.store.snapshot().desktop_widgets[0].id, {
        colors: { accent: "red" },
      }),
    );
    const invalid = f.store.exportData();
    invalid.desktop_widgets[0].id = invalid.widgets[0].id;
    await assert.rejects(
      f.store.importData(invalid, "replace"),
      /different IDs/i,
    );
    assert.equal(f.store.desktopCount(), 11);
    const legacy = JSON.parse(JSON.stringify(f.store.exportData()));
    delete legacy.desktop_widgets;
    delete legacy.settings.desktop_mode;
    await f.store.importData(legacy, "replace");
    assert.equal(f.store.snapshot().desktop_widgets.length, 0);
    assert.equal(f.store.snapshot().settings.desktop_mode, false);
  } finally {
    await f.cleanup();
  }
});
test("schema 2 upgrades preserve colors and pins and save a readable backup first", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-desktop-migration-"));
  let store = await Store.open(dir);
  try {
    const widget = store.snapshot().widgets[0];
    store.setDesktopPlacement(widget.id, placement);
    store.updateSettings({
      colors: { dark: { accent: "#c6a2ff" }, light: {} },
    });
    store.db.exec(
      "DROP TABLE desktop_widgets; ALTER TABLE settings DROP COLUMN desktop_mode; DELETE FROM schema_migrations; INSERT INTO schema_migrations VALUES (2, 'Initial schema', '2026-01-01T00:00:00Z'); PRAGMA user_version = 2;",
    );
    store.close();
    store = await Store.open(dir);
    assert.equal(store.db.pragma("user_version", { simple: true }), 3);
    assert.equal(store.snapshot().settings.colors.dark.accent, "#c6a2ff");
    assert.deepEqual(store.getWidget(widget.id).config.desktop, placement);
    assert.deepEqual(store.snapshot().desktop_widgets, []);
    const backups = await readdir(path.join(dir, "backups"));
    assert.equal(backups.length, 1);
    const backup = new Database(path.join(dir, "backups", backups[0]));
    try {
      assert.equal(backup.pragma("user_version", { simple: true }), 2);
    } finally {
      backup.close();
    }
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
