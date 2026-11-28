import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  rm,
  readdir,
  chmod,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Store, pathKey } from "../src/main/database/connection";
import { discover, detectStack } from "../src/main/scanner/discover";
import { overall, progress } from "../src/shared/progress";

async function fixture() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-test-"));
  const root = path.join(dir, "projects");
  await mkdir(root);
  const store = await Store.open(path.join(dir, "app"));
  const add = async (name: string, marker: string, content = "") => {
    const p = path.join(root, name);
    await mkdir(p, { recursive: true });
    await writeFile(path.join(p, marker), content);
    return p;
  };
  return {
    dir,
    root,
    store,
    add,
    async cleanup() {
      store.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
test("scanner covers every supported stack, is shallow, and never runs project code", async () => {
  const f = await fixture();
  try {
    const cases = [
      ["node", "package.json", "Node"],
      ["python", "pyproject.toml", "Python"],
      ["requirements", "requirements.txt", "Python"],
      ["django", "manage.py", "Django"],
      ["flutter", "pubspec.yaml", "Flutter"],
      ["rust", "Cargo.toml", "Rust"],
      ["java", "pom.xml", "Java"],
      ["gradle", "build.gradle", "Java"],
      ["go", "go.mod", "Go"],
      ["php", "composer.json", "PHP"],
      ["net", "app.csproj", ".NET"],
      ["solution", "app.sln", ".NET"],
      ["git", ".git", "Other"],
    ];
    for (const [name, marker] of cases) await f.add(name, marker);
    await f.add("nested/inside", "package.json");
    const result = await discover(f.root);
    assert.equal(result.projects.length, cases.length);
    for (const [name, , stack] of cases)
      assert.equal(result.projects.find((p) => p.name === name)?.stack, stack);
    assert.equal(
      detectStack(["requirements.txt"], { "requirements.txt": "Django>=5" }),
      "Django",
    );
    assert.equal(detectStack(["readme.md"]), null);
    await assert.rejects(discover(path.join(f.root, "absent")));
  } finally {
    await f.cleanup();
  }
});
test(
  "unreadable marker contents retain the project, while unreadable folders make a scan incomplete",
  { skip: process.platform === "win32" || process.getuid?.() === 0 },
  async () => {
    const f = await fixture();
    const locked = path.join(f.root, "locked");
    try {
      const python = await f.add("python", "requirements.txt", "Django");
      await chmod(path.join(python, "requirements.txt"), 0);
      const result = await discover(f.root);
      assert.equal(result.projects[0].stack, "Python");
      assert.ok(result.warnings.length > 0);
      assert.equal(result.complete, true);
      await f.add("locked", ".git");
      await chmod(locked, 0);
      const incomplete = await discover(f.root);
      assert.equal(incomplete.complete, false);
      assert.equal(incomplete.projects.length, 1);
    } finally {
      await chmod(locked, 0o700).catch(() => {});
      await f.cleanup();
    }
  },
);
test("rescan preserves manual data, flags disappearance and reattaches returning folders", async () => {
  const f = await fixture();
  try {
    const folder = await f.add("hello", "package.json");
    f.store.applyScan(f.root, await discover(f.root));
    const p = f.store.snapshot().projects[0];
    f.store.updateProject(p.id, {
      status: "Active",
      notes: "Keep this",
      progress_override: 27,
    });
    const t = f.store.addTask(p.id, "First task");
    f.store.updateProject(p.id, { pinned_task_id: t.id });
    await rm(folder, { recursive: true });
    f.store.applyScan(f.root, await discover(f.root));
    assert.equal(f.store.getProject(p.id).is_missing, true);
    await f.add("hello", "Cargo.toml");
    f.store.applyScan(f.root, await discover(f.root));
    const restored = f.store.getProject(p.id);
    assert.equal(restored.stack, "Rust");
    assert.equal(restored.notes, "Keep this");
    assert.equal(restored.progress_override, 27);
    assert.equal(restored.status, "Active");
    assert.equal(restored.is_missing, false);
    assert.equal(f.store.snapshot().tasks[0].id, t.id);
  } finally {
    await f.cleanup();
  }
});
test("incomplete scans do not mark existing projects missing", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    f.store.applyScan(f.root, {
      projects: [],
      complete: false,
      warnings: ["Unreadable folder"],
    });
    assert.equal(f.store.snapshot().projects[0].is_missing, false);
  } finally {
    await f.cleanup();
  }
});
test("progress is derived only from tasks or overrides; status remains manual", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    const p = f.store.snapshot().projects[0];
    assert.equal(progress(p, []), null);
    const t = f.store.addTask(p.id, "Finish");
    f.store.addTask(p.id, "Review");
    f.store.updateTask(t.id, { done: true });
    assert.equal(progress(p, f.store.snapshot().tasks), 50);
    assert.equal(f.store.getProject(p.id).status, "Planning");
    f.store.updateProject(p.id, { progress_override: 12.5 });
    assert.equal(
      overall(f.store.snapshot().projects, f.store.snapshot().tasks).value,
      12.5,
    );
    assert.throws(() =>
      f.store.updateProject(p.id, { progress_override: 101 }),
    );
    assert.throws(() => f.store.addTask(p.id, "   "));
    assert.throws(() => f.store.updateTask(t.id, { due_date: "2026-02-30" }));
  } finally {
    await f.cleanup();
  }
});
test("task reorder validates membership and removing a pinned task clears the pin", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    await f.add("b", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    const [p, other] = f.store.snapshot().projects;
    const a = f.store.addTask(p.id, "A"),
      b = f.store.addTask(p.id, "B");
    const external = f.store.addTask(other.id, "Other");
    assert.throws(() =>
      f.store.updateProject(p.id, { pinned_task_id: external.id }),
    );
    assert.throws(() => f.store.reorderTasks(p.id, [a.id, a.id]));
    f.store.reorderTasks(p.id, [b.id, a.id]);
    assert.equal(
      f.store.snapshot().tasks.filter((t) => t.project_id === p.id)[0].id,
      b.id,
    );
    f.store.updateProject(p.id, { pinned_task_id: a.id });
    f.store.deleteTask(a.id);
    assert.equal(f.store.getProject(p.id).pinned_task_id, null);
  } finally {
    await f.cleanup();
  }
});
test("export/replace round trip includes layouts and creates a real database backup", async () => {
  const f = await fixture();
  try {
    await f.add("a", "package.json");
    f.store.applyScan(f.root, await discover(f.root));
    const p = f.store.snapshot().projects[0];
    const t = f.store.addTask(p.id, "Saved task");
    f.store.updateProject(p.id, { pinned_task_id: t.id, notes: "Saved notes" });
    const data = f.store.exportData();
    f.store.updateTask(t.id, { title: "Changed" });
    await f.store.importData(data, "replace", f.root);
    assert.equal(f.store.snapshot().tasks[0].title, "Saved task");
    assert.equal(f.store.getProject(p.id).pinned_task_id, t.id);
    assert.equal(f.store.snapshot().widgets.length, data.widgets.length);
    const backups = await readdir(path.join(f.dir, "app", "backups"));
    assert.equal(backups.length, 1);
    assert.equal(
      await import("node:fs/promises").then((fs) =>
        fs
          .readFile(path.join(f.dir, "app", "backups", backups[0]))
          .then((b) => b.subarray(0, 15).toString()),
      ),
      "SQLite format 3",
    );
  } finally {
    await f.cleanup();
  }
});
test("invalid import leaves existing data intact; merge deduplicates by path and maps widget/task references", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    const p = f.store.snapshot().projects[0];
    const data = f.store.exportData();
    const bad = structuredClone(data);
    bad.projects[0].relative_folder = "../escape";
    await assert.rejects(f.store.importData(bad, "replace", f.root));
    assert.equal(f.store.snapshot().projects[0].id, p.id);
    const remapId = crypto.randomUUID();
    const incoming = structuredClone(data);
    incoming.projects[0].id = remapId;
    incoming.widgets.forEach((w) => {
      if (w.config.projectId === p.id) w.config.projectId = remapId;
    });
    await f.store.importData(incoming, "merge", f.root);
    assert.equal(f.store.snapshot().projects.length, 1);
    assert.ok(
      f.store
        .snapshot()
        .widgets.filter((w) => w.config.projectId)
        .every((w) => w.config.projectId === p.id),
    );
  } finally {
    await f.cleanup();
  }
});
test("saved state survives reopening and Windows path keys are case insensitive", async () => {
  const f = await fixture();
  try {
    f.store.updateSettings({ theme: "light" });
    f.store.close();
    const reopened = await Store.open(path.join(f.dir, "app"));
    assert.equal(reopened.snapshot().settings.theme, "light");
    reopened.close();
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
  assert.equal(
    pathKey("C:\\Projects\\HELLO", "win32"),
    pathKey("c:\\projects\\hello", "win32"),
  );
  assert.notEqual(pathKey("/tmp/A", "linux"), pathKey("/tmp/a", "linux"));
});
test("corrupt databases are preserved and opening an old schema creates a backup", async () => {
  const { default: Database } = await import("../src/main/database/sqlite");
  const dir = await mkdtemp(path.join(os.tmpdir(), "dashp-recovery-"));
  try {
    const corrupt = path.join(dir, "corrupt");
    await mkdir(path.join(corrupt, "data"), { recursive: true });
    const filename = path.join(corrupt, "data", "dashp.sqlite3");
    await writeFile(filename, "corrupt data to preserve");
    await assert.rejects(Store.open(corrupt));
    assert.equal(
      await import("node:fs/promises").then((fs) =>
        fs.readFile(filename, "utf8"),
      ),
      "corrupt data to preserve",
    );
    const old = path.join(dir, "old");
    await mkdir(path.join(old, "data"), { recursive: true });
    const db = new Database(path.join(old, "data", "dashp.sqlite3"));
    db.exec(
      "CREATE TABLE legacy_note (note TEXT); INSERT INTO legacy_note VALUES ('Keep me');",
    );
    db.close();
    const migrated = await Store.open(old);
    assert.equal((await readdir(path.join(old, "backups"))).length, 1);
    migrated.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("layout validation rejects invalid geometry and imported references fail before replacing data", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    const before = f.store.exportData(),
      board = before.dashboards[0];
    assert.throws(() =>
      f.store.saveLayout(board.id, [{ ...before.widgets[0], width: 13 }]),
    );
    assert.equal(f.store.snapshot().widgets.length, before.widgets.length);
    const broken = structuredClone(before);
    broken.projects[0].pinned_task_id = crypto.randomUUID();
    await assert.rejects(f.store.importData(broken, "replace", f.root));
    assert.equal(f.store.snapshot().projects.length, 1);
  } finally {
    await f.cleanup();
  }
});
test("late import conflicts roll the entire transaction back", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    await f.add("b", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    const before = f.store.exportData();
    const [a, b] = before.projects;
    const existing = f.store.addTask(a.id, "Keep original");
    const incoming = f.store.exportData();
    incoming.projects[0].name = "Should roll back";
    incoming.projects[0].updated_at = "2099-01-01T00:00:00.000Z";
    incoming.tasks.find((t) => t.id === existing.id)!.project_id = b.id;
    await assert.rejects(f.store.importData(incoming, "merge", f.root));
    assert.equal(f.store.getProject(a.id).name, a.name);
    assert.equal(f.store.snapshot().tasks[0].project_id, a.id);
  } finally {
    await f.cleanup();
  }
});
test("folder mapping applies during merge while retaining newer local project notes", async () => {
  const f = await fixture();
  try {
    await f.add("a", ".git");
    f.store.applyScan(f.root, await discover(f.root));
    const p = f.store.snapshot().projects[0];
    const exported = f.store.exportData();
    f.store.updateProject(p.id, { notes: "Newer local notes" });
    const moved = path.join(f.dir, "moved");
    await mkdir(moved);
    await f.store.importData(exported, "merge", moved);
    assert.equal(f.store.getProject(p.id).folder_path, path.join(moved, "a"));
    assert.equal(f.store.getProject(p.id).notes, "Newer local notes");
  } finally {
    await f.cleanup();
  }
});
