import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Database from "../src/main/database/sqlite";
import { Store } from "../src/main/database/connection";
import { palette, contrast, defaultColors } from "../src/shared/appearance";

test("default themes are monochrome and keep labels and controls readable", () => {
  for (const theme of ["light", "dark"] as const) {
    const values = palette(theme);
    const defaults = defaultColors(theme);
    assert.equal(values["--bg"], defaults.background);
    assert.equal(values["--accent"], defaults.accent);
    for (const value of Object.values(values)) {
      if (!/^#[0-9a-f]{6}$/i.test(value)) continue;
      assert.equal(value.slice(1, 3), value.slice(3, 5));
      assert.equal(value.slice(3, 5), value.slice(5, 7));
    }
    for (const surface of [
      "bg",
      "surface",
      "sidebar",
      "surface-hover",
      "input",
      "track",
    ]) {
      for (const foreground of [
        "text",
        "muted",
        "subtle",
        "accent-ink",
        "red",
        "amber",
        "blue",
      ]) {
        assert.ok(
          contrast(values[`--${foreground}`], values[`--${surface}`]) >= 4.5,
          `${theme}: ${foreground} on ${surface}`,
        );
      }
    }
    assert.ok(contrast(values["--accent-text"], values["--accent"]) >= 4.5);
  }
});

test("custom palettes keep text readable with very light, dark, and midtone colors", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const background of [
      "#000000",
      "#ffffff",
      "#777777",
      "#806040",
      "#1b1426",
      "#ff00ff",
      "#00ff00",
      "#0000ff",
    ]) {
      const colors = palette(theme, { background, accent: background });
      assert.equal(colors["--bg"], background);
      assert.equal(colors["--accent"], background);
      assert.ok(contrast(colors["--accent-text"], background) >= 4.5);
      for (const token of [
        "bg",
        "sidebar",
        "surface",
        "surface-hover",
        "input",
        "track",
      ]) {
        for (const text of ["text", "muted", "subtle", "accent-ink"]) {
          assert.ok(
            contrast(colors[`--${text}`], colors[`--${token}`]) >= 4.5,
            `${theme} ${background}: ${text} on ${token}`,
          );
        }
      }
    }
    const invalid = palette(theme, {
      accent: "url(https://example.com)",
      background: "invalid",
    });
    assert.deepEqual(invalid, palette(theme));
  }
});
test("logo colors adapt to accents and keep the monogram and counters readable", () => {
  assert.notEqual(
    palette("dark")["--logo-ink"],
    palette("light")["--logo-ink"],
  );
  for (const theme of ["dark", "light"] as const) {
    for (const background of [
      "#000000",
      "#ffffff",
      "#777777",
      "#ff00ff",
      "#00ff00",
      "#0000ff",
      "#1b1426",
      "#fff2e9",
    ]) {
      for (const accent of [
        background,
        "#ffffff",
        "#000000",
        "#5ce1e6",
        "#c6a2ff",
        "#ffb48b",
      ]) {
        const colors = palette(theme, { background, accent });
        assert.equal(colors["--logo-cutout"], background);
        for (const surface of ["bg", "sidebar", "surface"])
          assert.ok(
            contrast(colors["--logo-ink"], colors[`--${surface}`]) >= 4.5,
            `${theme}: logo on ${surface} with ${accent} / ${background}`,
          );
      }
    }
  }
});
test("colors validate, survive restart and export/replace, and unrelated settings preserve them", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-colors-"));
  let store = await Store.open(dir);
  try {
    store.updateSettings({
      colors: {
        dark: { accent: "#C6A2FF", background: "#1b1426" },
        light: { accent: "#7540b6" },
      },
    });
    const expected = store.snapshot().settings.colors;
    assert.equal(expected.dark.accent, "#c6a2ff");
    store.updateSettings({
      theme: "light",
      editor_command: "code --new-window",
    });
    assert.deepEqual(store.snapshot().settings.colors, expected);
    for (const invalid of [
      "#fff",
      "red",
      "#1234567",
      "#12zz00",
      "url(file:///x)",
    ]) {
      assert.throws(() =>
        store.updateSettings({
          colors: { dark: { accent: invalid }, light: {} },
        }),
      );
    }
    const data = store.exportData();
    store.close();
    store = await Store.open(dir);
    assert.deepEqual(store.snapshot().settings.colors, expected);
    store.updateSettings({ colors: { dark: {}, light: {} } });
    await store.importData(data, "replace");
    assert.deepEqual(store.snapshot().settings.colors, expected);
    assert.equal((await readdir(path.join(dir, "backups"))).length, 1);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("legacy exports import with default colors and merge keeps local preferences", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-legacy-colors-"));
  const store = await Store.open(dir);
  try {
    const legacy = JSON.parse(JSON.stringify(store.exportData()));
    delete legacy.settings.colors;
    store.updateSettings({
      colors: { dark: { accent: "#ffb48b" }, light: {} },
    });
    await store.importData(legacy, "merge");
    assert.equal(store.snapshot().settings.colors.dark.accent, "#ffb48b");
    await store.importData(legacy, "replace");
    assert.deepEqual(store.snapshot().settings.colors, { dark: {}, light: {} });
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("version 1 databases are backed up before the color migration and keep their data", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-color-migration-"));
  let store = await Store.open(dir);
  try {
    const widget = store.snapshot().widgets[0];
    store.updateWidgetConfig(widget.id, { text: "Keep my notes" });
    store.updateSettings({ theme: "light", editor_command: "custom-editor" });
    store.db.exec(
      "DROP TABLE desktop_widgets; ALTER TABLE settings DROP COLUMN desktop_mode; ALTER TABLE settings DROP COLUMN colors_json; DELETE FROM schema_migrations; INSERT INTO schema_migrations VALUES (1, 'Initial schema', '2026-01-01T00:00:00Z'); PRAGMA user_version = 1;",
    );
    store.close();
    store = await Store.open(dir);
    assert.equal(store.db.pragma("user_version", { simple: true }), 3);
    assert.equal(store.snapshot().settings.editor_command, "custom-editor");
    assert.equal(store.snapshot().settings.theme, "light");
    assert.equal(store.getWidget(widget.id).config.text, "Keep my notes");
    assert.deepEqual(store.snapshot().settings.colors, { dark: {}, light: {} });
    const backups = await readdir(path.join(dir, "backups"));
    assert.equal(backups.length, 1);
    const backup = new Database(path.join(dir, "backups", backups[0]));
    try {
      assert.equal(backup.pragma("user_version", { simple: true }), 1);
      assert.equal(
        backup.prepare("SELECT editor_command FROM settings").get()
          ?.editor_command,
        "custom-editor",
      );
      assert.ok(
        !(
          backup.prepare("PRAGMA table_info(settings)").all() as {
            name: string;
          }[]
        ).some((column) => column.name === "colors_json"),
      );
    } finally {
      backup.close();
    }
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
