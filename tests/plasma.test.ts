import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Store } from "../src/main/database/connection";
import { discover } from "../src/main/scanner/discover";
import {
  plasmaSnapshot,
  writePlasmaSnapshot,
} from "../src/main/plasma/snapshot";
import { desktopProjects } from "../src/shared/desktop-projects";
import {
  installPlasmaWidget,
  addWidgetScript,
} from "../src/main/plasma/install";
test("native widget installs without shell interpolation and falls back to Add Widgets when scripting is unavailable", async () => {
  const calls: { file: string; args: string[] }[] = [];
  const run = async (file: string, args: string[]) => {
    calls.push({ file, args });
    if (file === "kpackagetool6") return { stdout: "Installed" };
    throw new Error("Scripting disabled");
  };
  const result = await installPlasmaWidget(
    "/a folder/with $literal characters",
    false,
    run,
  );
  assert.equal(result.added, false);
  assert.match(result.message, /Add Widgets/);
  assert.deepEqual(calls[0].args, [
    "--type",
    "Plasma/Applet",
    "--install",
    "/a folder/with $literal characters",
  ]);
  assert.doesNotMatch(addWidgetScript, /KWin|kwinrulesrc|new Panel/);
  const existing = await installPlasmaWidget(
    "/package",
    true,
    async (file, args) => {
      if (file === "kpackagetool6") {
        assert.equal(args[2], "--upgrade");
        return { stdout: "Upgraded" };
      }
      return { stdout: "dashp-present:42" };
    },
  );
  assert.equal(existing.added, true);
});
test("native Plasma data uses dashboard progress, keeps plain text and remains available after app exit", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "dashp-plasma-data-"));
  const store = await Store.open(path.join(folder, "app"));
  try {
    const projects = path.join(folder, "projects");
    await mkdir(path.join(projects, "sample"), { recursive: true });
    await writeFile(path.join(projects, "sample/package.json"), "{}");
    store.applyScan(projects, await discover(projects));
    const project = store.snapshot().projects[0];
    const first = store.addTask(project.id, "A task");
    store.addTask(project.id, "<img src=x> next task");
    store.updateTask(first.id, { done: true });
    store.updateProject(project.id, {
      name: "<b>Plain project name</b>",
      status: "Active",
    });
    let snapshot = store.snapshot();
    assert.equal(plasmaSnapshot(snapshot).overall, 50);
    assert.deepEqual(
      plasmaSnapshot(snapshot).projects,
      desktopProjects(snapshot).projects,
    );
    store.updateProject(project.id, { progress_override: 73 });
    snapshot = store.snapshot();
    writePlasmaSnapshot(store.folder, snapshot);
    const file = path.join(store.folder, "plasma-data.json"),
      data = JSON.parse(await readFile(file, "utf8"));
    assert.equal(data.overall, 73);
    assert.equal(data.projects[0].nextStep, "<img src=x> next task");
    assert.equal(data.projects[0].name, "<b>Plain project name</b>");
    assert.equal(data.version, 1);
    assert.match(data.colors.accent, /^#[0-9a-f]{6}$/i);
    assert.equal(data.tasks, undefined);
    assert.equal(data.settings, undefined);
    store.close();
    assert.equal(JSON.parse(await readFile(file, "utf8")).overall, 73);
  } finally {
    try {
      store.close();
    } catch {}
    await rm(folder, { recursive: true, force: true });
  }
});
