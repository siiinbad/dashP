import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { changeWidgetPage } from "./widget-page-checks.mjs";

const temp = await mkdtemp(path.join(os.tmpdir(), "dashp-ui-"));
const projects = path.join(temp, "projects");
let userData = path.join(temp, "app");
await mkdir(path.join(projects, "atlas-api"), { recursive: true });
await mkdir(path.join(projects, "lumen-ui"), { recursive: true });
await writeFile(
  path.join(projects, "atlas-api", "manage.py"),
  "# Test fixture only",
);
await writeFile(path.join(projects, "lumen-ui", "package.json"), "{}");
await mkdir("test-results", { recursive: true });
const env = {
  ...process.env,
  DASHP_DATA_DIR: userData,
  XDG_CONFIG_HOME: path.join(temp, "config"),
};
delete env.ELECTRON_RUN_AS_NODE;
let app;
const errors = [];
async function launch() {
  app = await electron.launch({
    executablePath: process.env.DASHP_PACKAGED_EXECUTABLE || undefined,
    args: [...(process.env.DASHP_PACKAGED_EXECUTABLE ? [] : ["."])],
    env,
    timeout: 45000,
  });
  userData = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.ok(
    userData.startsWith(temp),
    "UI tests must use an isolated data directory",
  );
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1360, height: 900 });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.waitForLoadState("domcontentloaded");
  await app.evaluate(async ({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window.isVisible())
      await new Promise((resolve) => window.once("show", resolve));
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  return page;
}
// CSP intentionally prevents eval in the renderer; polling occurs in the test host.
async function until(page, predicate) {
  for (let i = 0; i < 100; i++) {
    const snapshot = await page.evaluate(() => window.dashp.snapshot());
    if (predicate(snapshot)) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error("Timed out waiting for persisted state");
}
async function revealWidget(page, type) {
  const target = page.locator(`.widget-page-grid [data-widget-type="${type}"]`);
  while (
    await page
      .getByRole("button", { name: "Previous widgets", exact: true })
      .isEnabled()
  )
    await changeWidgetPage(page, "previous");
  for (let i = 0; i < 100; i++) {
    if (await target.count()) return;
    const next = page.getByRole("button", {
      name: "Next widgets",
      exact: true,
    });
    if (!(await next.isEnabled())) break;
    await changeWidgetPage(page, "next");
  }
  throw new Error(`Widget ${type} was not reachable through pagination`);
}
try {
  if (process.platform === "linux" && !process.env.DASHP_PACKAGED_EXECUTABLE) {
    await mkdir(userData, { recursive: true });
    await mkdir(path.join(temp, "config/autostart"), { recursive: true });
    await writeFile(
      path.join(temp, "config/autostart/dashp.desktop"),
      "[Desktop Entry]\nType=Application\nName=dashP desktop tiles\nExec=dashp --tiles-only\nX-dashP-Owned=true\n",
    );
    await writeFile(
      path.join(userData, "tiles.json"),
      JSON.stringify({
        version: 1,
        startOnLogin: true,
        tiles: [
          {
            id: "17d22f93-c646-4126-a631-b20d04fa6d4e",
            type: "overall",
            cols: 2,
            rows: 2,
            col: 0,
            row: 0,
            displayId: "retired-monitor",
          },
        ],
      }),
    );
  }
  let page = await launch();
  if (process.platform === "linux") {
    assert.equal(await page.evaluate(() => window.dashp.platform), "linux");
    assert.equal(
      app.windows().length,
      1,
      "Plasma starts without Electron tile windows",
    );
    assert.equal(
      (await page.evaluate(() => window.tiles.state())).startOnLogin,
      false,
    );
    await assert.rejects(
      readFile(path.join(temp, "config/autostart/dashp.desktop")),
      /ENOENT/,
    );
    await assert.rejects(
      page.evaluate(() => window.tiles.edit(true)),
      /native widget|desktop Edit Mode/,
    );
    await assert.rejects(
      readFile(path.join(temp, "config/kwinrulesrc")),
      /ENOENT/,
    );
  }
  await page
    .getByRole("button", { name: "Choose your projects folder" })
    .waitFor();
  await page.screenshot({ path: "test-results/first-run.png" });
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folder],
    });
  }, projects);
  await page
    .getByRole("button", { name: "Choose your projects folder" })
    .click();
  await page.getByText("Your work, in view", { exact: false }).waitFor();
  await until(page, (s) => s.projects.length === 2 && s.widgets.length === 6);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight + 1,
    ),
    "The default six-widget dashboard fits a 1360 × 900 window",
  );
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  assert.equal(
    await app.evaluate(
      ({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()
          .sandbox,
    ),
    true,
  );
  const blockedDirective = await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.addEventListener(
          "securitypolicyviolation",
          (event) => resolve(event.violatedDirective),
          { once: true },
        );
        void fetch("https://example.invalid/dashp-offline-check").catch(
          () => {},
        );
        setTimeout(() => resolve(null), 500);
      }),
  );
  assert.equal(blockedDirective, "connect-src");
  await page.getByRole("button", { name: "atlas-api", exact: true }).click();
  await page
    .getByRole("textbox", { name: "New task title" })
    .fill("Implement request validation");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page
    .getByRole("textbox", { name: "New task title" })
    .fill("Write integration tests");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page
    .getByRole("checkbox", {
      name: "Complete Implement request validation",
      exact: true,
    })
    .check();
  await page.getByLabel("Status", { exact: true }).selectOption("Active");
  await page
    .getByLabel("Project notes", { exact: true })
    .fill("Focus on the API contracts.");
  await page
    .getByLabel("Dev server command", { exact: true })
    .fill(
      process.platform === "win32"
        ? "echo server-ready && ping -n 30 127.0.0.1 > nul"
        : 'printf "server-ready\\n"; sleep 30',
    );
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await until(
    page,
    (s) =>
      s.projects[0].status === "Active" &&
      s.tasks.filter((t) => t.done).length === 1,
  );
  await page
    .getByRole("button", { name: "Write integration tests", exact: true })
    .click();
  await page
    .getByLabel("Notes", { exact: true })
    .fill("Include invalid payloads.");
  await page.getByLabel("Priority", { exact: true }).selectOption("high");
  await page.getByLabel("Due date", { exact: true }).fill("2026-01-02");
  await page.getByRole("button", { name: "Save task", exact: true }).click();
  await until(page, (s) => s.tasks.some((t) => t.priority === "high"));
  await page
    .getByRole("button", { name: "Start atlas-api server", exact: true })
    .click();
  await page
    .locator(".server-indicator")
    .getByText("Running", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Stop atlas-api server", exact: true })
    .click();
  await page
    .locator(".server-indicator")
    .getByText("Stopped", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Back to workspace", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit layout", exact: true }).click();
  await page.getByRole("button", { name: "Add widget", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Notes A little room to think.",
      exact: false,
    })
    .click();
  await page
    .getByLabel("Scratch pad notes", { exact: true })
    .fill("Ship one small thing today.");
  await page.getByRole("button", { name: "Done editing", exact: true }).click();
  await until(page, (s) =>
    s.widgets.some((w) => w.config.text === "Ship one small thing today."),
  );
  // Ensure project launch controls fit in the default card without scrolling.
  await revealWidget(page, "project");
  assert.equal(
    await page
      .locator(".project-widget")
      .first()
      .evaluate((el) => {
        const bottom = el
          .querySelector(".project-widget-bottom")
          .getBoundingClientRect();
        const body = el.closest(".widget-body").getBoundingClientRect();
        return bottom.bottom <= body.bottom;
      }),
    true,
  );
  await page.screenshot({
    path: "test-results/dashboard-dark.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Edit layout", exact: true }).click();
  for (const label of [
    "Blocked",
    "Quick add",
    "Recently updated",
    "Launcher",
  ]) {
    await page.getByRole("button", { name: "Add widget", exact: true }).click();
    await page
      .locator(".widget-picker")
      .getByRole("button", { name: new RegExp(label) })
      .click();
  }
  await page.getByRole("button", { name: "Done editing", exact: true }).click();
  await until(
    page,
    (s) => new Set(s.widgets.map((w) => w.widget_type)).size === 10,
  );
  await revealWidget(page, "quick-add");
  await page
    .locator(".quick-widget input")
    .fill("Review the release checklist");
  assert.equal(
    await page.locator(".quick-widget").evaluate((form) => {
      const action = form
        .querySelector("button[type=submit]")
        .getBoundingClientRect();
      const body = form.closest(".widget-body");
      return (
        body.scrollTop === 0 &&
        action.bottom <= body.getBoundingClientRect().bottom
      );
    }),
    true,
    "The quick-add action fits without scrolling its default widget",
  );
  await page.locator(".quick-widget button[type=submit]").click();
  const added = await until(page, (s) =>
    s.tasks.some((t) => t.title === "Review the release checklist"),
  );
  await page.evaluate(async (snapshot) => {
    await window.dashp.deleteTask(
      snapshot.tasks.find((t) => t.title === "Review the release checklist").id,
    );
    const project = snapshot.projects.find((p) => p.name === "lumen-ui");
    await window.dashp.updateProject(project.id, {
      status: "Blocked",
      notes: "Waiting for the design review.",
    });
  }, added);
  await revealWidget(page, "blocked");
  await page
    .locator(".blocked-row")
    .getByText("Waiting for the design review.", { exact: true })
    .waitFor();
  await revealWidget(page, "launcher");
  assert.equal(await page.locator(".launcher-row").count(), 2);
  await revealWidget(page, "recent");
  assert.equal(await page.locator(".recent-row").count(), 2);
  const sparse = await page.evaluate(async () => {
    const data = await window.dashp.snapshot();
    const board = data.settings.active_dashboard_id;
    const widgets = data.widgets
      .filter((widget) => widget.dashboard_id === board)
      .map((widget, index) => ({ ...widget, x: 0, y: index * 10 }));
    await window.dashp.saveLayout(board, widgets);
    return widgets;
  });
  await until(page, (s) => s.widgets.some((widget) => widget.y >= 100));
  // Native grid drag and resize, followed by a persisted-coordinate assertion.
  await page.getByRole("button", { name: "Edit layout", exact: true }).click();
  await page.getByRole("button", { name: "Pack widgets", exact: true }).click();
  const packed = await until(
    page,
    (s) =>
      Math.max(...s.widgets.map((widget) => widget.y + widget.height)) < 40,
  );
  assert.deepEqual(
    packed.widgets.map(({ x, y, updated_at, ...widget }) => widget),
    sparse.map(({ x, y, updated_at, ...widget }) => widget),
  );
  const header = page.locator(".widget-drag").first();
  const box = await header.boundingBox();
  await page.mouse.move(box.x + 25, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 130, { steps: 12 });
  await page.mouse.up();
  await new Promise((resolve) => setTimeout(resolve, 250));
  await page
    .getByRole("button", { name: "Settings for Overall progress", exact: true })
    .click();
  await page.getByLabel("Height", { exact: true }).fill("6");
  await page.getByRole("button", { name: "Save widget", exact: true }).click();
  await until(
    page,
    (s) => s.widgets.find((w) => w.widget_type === "overall").height === 6,
  );
  await page.getByRole("button", { name: "Pack widgets", exact: true }).click();
  await page.getByRole("button", { name: "Done editing", exact: true }).click();
  await page.keyboard.press("Control+k");
  await page.getByRole("textbox", { name: "Search projects" }).fill("lumen");
  assert.equal(await page.locator(".library-card").count(), 1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.setViewportSize({ width: 780, height: 560 });
  for (const name of ["General", "Appearance", "Desktop", "Data", "Privacy"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight + 1,
      ),
      `${name} settings fit a 780 × 560 window`,
    );
  }
  await page.getByRole("tab", { name: "General", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(
    await page
      .getByRole("tab", { name: "Appearance", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  await page.screenshot({
    path: "test-results/settings-compact.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.getByRole("tab", { name: "General", exact: true }).click();
  const savedEditor = await page
    .getByLabel("Editor command", { exact: true })
    .inputValue();
  await page
    .getByLabel("Editor command", { exact: true })
    .fill("code --reuse-window");
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("tab", { name: "General", exact: true }).click();
  assert.equal(
    await page.getByLabel("Editor command", { exact: true }).inputValue(),
    "code --reuse-window",
    "Draft preferences survive switching Settings categories",
  );
  await page.getByLabel("Editor command", { exact: true }).fill(savedEditor);
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByLabel("Theme", { exact: true }).selectOption("light");
  await page
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await until(page, (s) => s.settings.theme === "light");
  const exportFile = path.join(temp, "workspace.json");
  await app.evaluate(({ dialog }, filename) => {
    dialog.showSaveDialog = async () => ({
      canceled: false,
      filePath: filename,
    });
  }, exportFile);
  await page.getByRole("tab", { name: "Data", exact: true }).click();
  await page.getByRole("button", { name: "Export data", exact: true }).click();
  for (let i = 0; i < 50; i++) {
    try {
      await readFile(exportFile);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  }
  const exported = JSON.parse(await readFile(exportFile, "utf8"));
  assert.equal(exported.tasks.length, 2);
  await app.evaluate(({ dialog }, filename) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [filename],
    });
  }, exportFile);
  await page.getByRole("button", { name: "Import data", exact: true }).click();
  await page.getByLabel("Import mode", { exact: true }).selectOption("replace");
  await page
    .getByRole("button", { name: "Back up & replace", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.ok((await readdir(path.join(userData, "backups"))).length > 0);
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page.screenshot({
    path: "test-results/dashboard-light.png",
    fullPage: true,
  });
  const beforeResize = (await page.evaluate(() => window.dashp.snapshot()))
    .widgets;
  await page.setViewportSize({ width: 780, height: 820 });
  await new Promise((resolve) => setTimeout(resolve, 200));
  await page.screenshot({
    path: "test-results/dashboard-narrow.png",
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  assert.equal(
    await page
      .locator(".widget-page-grid > .widget")
      .evaluateAll(
        (items) =>
          new Set(
            items.map((item) => Math.round(item.getBoundingClientRect().left)),
          ).size,
      ),
    2,
    "A narrow desktop window keeps two widget columns",
  );
  assert.deepEqual(
    (await page.evaluate(() => window.dashp.snapshot())).widgets,
    beforeResize,
  );
  const reached = new Set();
  await revealWidget(page, "overall");
  for (let i = 0; i < 100; i++) {
    for (const id of await page
      .locator(".widget-page-grid > .widget")
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute("data-widget-id")),
      ))
      reached.add(id);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight + 1,
      ),
      "Dashboard pages stay within the window",
    );
    const next = page.getByRole("button", {
      name: "Next widgets",
      exact: true,
    });
    if (!(await next.isEnabled())) break;
    await changeWidgetPage(page, "next");
  }
  assert.deepEqual(
    [...reached].sort(),
    beforeResize.map((widget) => widget.id).sort(),
  );
  await page.setViewportSize({ width: 780, height: 560 });
  await revealWidget(page, "project");
  assert.ok(
    await page
      .locator(".project-widget")
      .first()
      .evaluate((widget) => {
        const body = widget.closest(".widget-body");
        return body.scrollHeight <= body.clientHeight + 1;
      }),
    "A project card fits without an inner scrollbar at the minimum window height",
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight + 1,
    ),
    "Dashboard fits the minimum window height",
  );
  await page.screenshot({
    path: "test-results/dashboard-compact.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Edit layout", exact: true }).click();
  await page.setViewportSize({ width: 1360, height: 900 });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const restoredGeometry = await page
    .locator(".grid-stack-item")
    .evaluateAll((items) =>
      items.map((item) => ({
        id: item.getAttribute("gs-id"),
        x: Number(item.getAttribute("gs-x") || 0),
        y: Number(item.getAttribute("gs-y") || 0),
        width: Number(item.getAttribute("gs-w")),
        height: Number(item.getAttribute("gs-h")),
      })),
    );
  for (const widget of beforeResize)
    assert.deepEqual(
      restoredGeometry.find((item) => item.id === widget.id),
      {
        id: widget.id,
        x: widget.x,
        y: widget.y,
        width: widget.width,
        height: widget.height,
      },
    );
  await page.getByRole("button", { name: "Done editing", exact: true }).click();
  await page.setViewportSize({ width: 780, height: 820 });
  await page
    .getByRole("button", { name: "Add dashboard", exact: true })
    .click();
  await page.getByLabel("Board name", { exact: true }).fill("Focus");
  await page.getByRole("button", { name: "Create board", exact: true }).click();
  await until(page, (s) => s.dashboards.length === 2);
  await page
    .getByLabel("Dashboard", { exact: true })
    .selectOption({ label: "My dashboard" });
  await until(
    page,
    (s) =>
      s.dashboards.find((b) => b.id === s.settings.active_dashboard_id)
        ?.name === "My dashboard",
  );
  await app.close();
  app = null;
  page = await launch();
  await page.getByText("Your work, in view", { exact: false }).waitFor();
  const restored = await until(
    page,
    (s) => s.tasks.length === 2 && s.settings.theme === "light",
  );
  assert.ok(
    restored.widgets.some(
      (w) => w.config.text === "Ship one small thing today.",
    ),
  );
  await rm(path.join(projects, "lumen-ui"), { recursive: true });
  await page.getByRole("button", { name: "Rescan", exact: true }).click();
  await until(
    page,
    (s) => s.projects.find((p) => p.name === "lumen-ui")?.is_missing,
  );
  if (process.platform === "linux") {
    const nativeData = JSON.parse(
      await readFile(path.join(userData, "plasma-data.json"), "utf8"),
    );
    assert.equal(nativeData.version, 1);
    assert.equal(nativeData.projects.length, 2);
    assert.equal(
      nativeData.projects.find((p) => p.name === "lumen-ui").missing,
      true,
    );
    await assert.rejects(
      readFile(path.join(temp, "config/kwinrulesrc")),
      /ENOENT/,
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: first run, discovery, tasks, status, priority/due date, launcher, all ten widget types, widget persistence, grid interaction, multiple boards, search, themes, export/import, responsive layout, restart, missing-folder preservation.",
  );
} catch (error) {
  if (app) {
    try {
      const p = await app.firstWindow();
      await p.screenshot({ path: "test-results/failure.png", fullPage: true });
    } catch {}
  }
  throw error;
} finally {
  if (app) await app.close();
  await rm(temp, { recursive: true, force: true });
}
