import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { assertAdaptiveLogo } from "./logo-checks.mjs";
import { changeWidgetPage } from "./widget-page-checks.mjs";

const temporary = await mkdtemp(path.join(os.tmpdir(), "dashp-floating-"));
const projects = path.join(temporary, "projects");
await mkdir(path.join(projects, "desk-api"), { recursive: true });
await writeFile(path.join(projects, "desk-api", "package.json"), "{}");
await mkdir("test-results", { recursive: true });
const executable = process.argv.includes("--packaged")
  ? path.resolve(process.argv[process.argv.indexOf("--packaged") + 1])
  : undefined;
if (executable && process.platform !== "linux")
  throw new Error(
    "Packaged desktop tests require Linux XDG profile isolation. Use npm run test:desktop for an isolated development profile on Windows.",
  );
const env = {
  ...process.env,
  DASHP_DATA_DIR: path.join(temporary, "app"),
  XDG_CONFIG_HOME: path.join(temporary, "config"),
};
delete env.ELECTRON_RUN_AS_NODE;
let application;
let profilePath;
const errors = [];
async function launch() {
  application = await electron.launch({
    executablePath: executable,
    args: [
      ...(executable ? [] : ["."]),
      ...(process.platform === "linux" && process.argv.includes("--x11")
        ? ["--ozone-platform=x11", "--class=dashP-tile"]
        : []),
    ],
    env,
    timeout: 45000,
  });
  const dataPath = await application.evaluate(({ app }) =>
    app.getPath("userData"),
  );
  profilePath = dataPath;
  assert.ok(
    dataPath.startsWith(temporary),
    "Desktop tests require an isolated profile",
  );
  const page = await application.firstWindow();
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
}
async function until(page, predicate) {
  for (let i = 0; i < 100; i++) {
    const snapshot = await page.evaluate(() => window.dashp.snapshot());
    if (predicate(snapshot)) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error("Desktop state was not persisted");
}
async function widgetPage(id) {
  for (let i = 0; i < 100; i++) {
    const page = application
      .windows()
      .find(
        (page) => new URL(page.url()).searchParams.get("desktopWidget") === id,
      );
    if (page) {
      page.on("pageerror", (error) => errors.push(error.message));
      await page
        .getByRole("button", { name: "Open dashboard", exact: true })
        .waitFor();
      return page;
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error("The floating widget did not open");
}
async function dashboardVisible() {
  return application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => !window.webContents.getURL().includes("desktopWidget="))
      ?.isVisible(),
  );
}
async function closeDashboard() {
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => !window.webContents.getURL().includes("desktopWidget="))
      ?.close(),
  );
  assert.equal(await dashboardVisible(), false);
}
async function revealDashboardWidget(page, id) {
  while (
    await page
      .getByRole("button", { name: "Previous widgets", exact: true })
      .isEnabled()
  )
    await changeWidgetPage(page, "previous");
  for (let i = 0; i < 100; i++) {
    if (
      await page.locator(`.widget-page-grid [data-widget-id="${id}"]`).count()
    )
      return;
    const next = page.getByRole("button", {
      name: "Next widgets",
      exact: true,
    });
    if (!(await next.isEnabled())) break;
    await changeWidgetPage(page, "next");
  }
  throw new Error("The saved dashboard widget was not reachable");
}
try {
  let main = await launch();
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folder],
    });
  }, projects);
  await main
    .getByRole("button", { name: "Choose your projects folder", exact: true })
    .click();
  let snapshot = await until(main, (value) =>
    value.widgets.some((widget) => widget.widget_type === "project"),
  );
  const card = snapshot.widgets.find(
    (widget) => widget.widget_type === "project",
  );
  await main
    .getByRole("button", { name: "Desktop widgets", exact: true })
    .click();
  if (process.platform === "linux")
    await main.getByText("Floating widget windows", { exact: true }).click();
  await main
    .getByRole("dialog", { name: "Widgets on your desktop", exact: true })
    .locator(".desktop-picker-row")
    .filter({ hasText: "desk-api" })
    .getByRole("button", { name: "Pin", exact: true })
    .click();
  let floating = await widgetPage(card.id);
  const capabilities = await floating.evaluate(() =>
    window.dashp.desktopCapabilities(),
  );
  assert.equal(
    await floating.evaluate(() => typeof window.require),
    "undefined",
  );
  assert.equal(
    await floating.evaluate(() =>
      window.dashp.updateSettings({ theme: "light" }).then(
        () => false,
        () => true,
      ),
    ),
    true,
  );
  await main.getByRole("button", { name: "Close dialog", exact: true }).click();
  await main.getByRole("button", { name: "Settings", exact: true }).click();
  await main.getByRole("tab", { name: "Appearance", exact: true }).click();
  await main.getByRole("button", { name: "Violet", exact: true }).click();
  await assertAdaptiveLogo(main, ".color-preview .brand-mark svg");
  for (const color of ["#ffffff", "#000000", "#777777"]) {
    await main.getByLabel("Accent hex", { exact: true }).fill(color);
    await main.getByLabel("Background hex", { exact: true }).fill(color);
    await assertAdaptiveLogo(main, ".color-preview .brand-mark svg");
  }
  await main.getByRole("button", { name: "Violet", exact: true }).click();
  await main.getByLabel("Accent hex", { exact: true }).fill("invalid");
  await main
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  assert.deepEqual(
    (await main.evaluate(() => window.dashp.snapshot())).settings.colors,
    { dark: {}, light: {} },
  );
  await main.getByLabel("Accent hex", { exact: true }).fill("#c6a2ff");
  await main
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await until(main, (value) => value.settings.colors.dark.accent === "#c6a2ff");
  const assertColors = async (page, accent, background) => {
    await page.waitForFunction(
      ({ accent, background }) => {
        const style = getComputedStyle(document.documentElement);
        return (
          style.getPropertyValue("--accent").trim() === accent &&
          style.getPropertyValue("--bg").trim() === background
        );
      },
      { accent, background },
    );
    await assertAdaptiveLogo(page);
  };
  await assertColors(main, "#c6a2ff", "#1b1426");
  await assertColors(floating, "#c6a2ff", "#1b1426");
  await main.getByLabel("Theme", { exact: true }).selectOption("light");
  await main.getByRole("button", { name: "Ocean", exact: true }).click();
  await main
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await assertColors(floating, "#235eb5", "#edf4ff");
  await main
    .getByRole("button", { name: "Reset light colors", exact: true })
    .click();
  await main
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await assertColors(floating, "#171717", "#f2f2f2");
  await main
    .locator(".brand")
    .screenshot({ path: "test-results/logo-light.png" });
  await main.getByLabel("Theme", { exact: true }).selectOption("dark");
  assert.equal(
    await main.getByLabel("Accent hex", { exact: true }).inputValue(),
    "#c6a2ff",
  );
  await main
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await assertColors(floating, "#c6a2ff", "#1b1426");
  await main.getByLabel("Background hex", { exact: true }).fill("#191324");
  await main
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await assertColors(main, "#c6a2ff", "#191324");
  await assertColors(floating, "#c6a2ff", "#191324");
  await main
    .locator(".brand")
    .screenshot({ path: "test-results/logo-custom.png" });
  await main
    .locator(".color-preview")
    .screenshot({ path: "test-results/color-preview.png" });
  await main.getByRole("button", { name: "Overview", exact: true }).click();
  await floating
    .getByRole("textbox", { name: "Quick task for desk-api", exact: true })
    .fill("Task from the desktop");
  await floating
    .getByRole("button", { name: "Add task to desk-api", exact: true })
    .click();
  await until(main, (value) =>
    value.tasks.some((task) => task.title === "Task from the desktop"),
  );
  await floating.getByRole("button", { name: "desk-api", exact: true }).click();
  await main
    .getByRole("checkbox", {
      name: "Complete Task from the desktop",
      exact: true,
    })
    .check();
  await floating.locator('[role=progressbar][aria-valuenow="100"]').waitFor();
  await main
    .getByRole("button", { name: "Back to workspace", exact: true })
    .click();
  if (capabilities.alwaysOnTop) {
    await floating
      .getByRole("button", {
        name: "Keep widget above other windows",
        exact: true,
      })
      .click();
    await until(
      main,
      (value) =>
        value.widgets.find((widget) => widget.id === card.id)?.config.desktop
          .alwaysOnTop === false,
    );
  }
  await application.evaluate(
    ({ BrowserWindow }, { id, positioning }) => {
      const window = BrowserWindow.getAllWindows().find((window) =>
        window.webContents.getURL().includes(id),
      );
      if (positioning)
        window.setBounds({ x: 32, y: 64, width: 420, height: 420 });
      else window.setSize(420, 420);
    },
    { id: card.id, positioning: capabilities.positioning },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    const actual = await application.evaluate(
      ({ BrowserWindow }, id) =>
        BrowserWindow.getAllWindows()
          .find((window) => window.webContents.getURL().includes(id))
          .getBounds(),
      card.id,
    );
    snapshot = await main.evaluate(() => window.dashp.snapshot());
    const saved = snapshot.widgets.find((widget) => widget.id === card.id)
      ?.config.desktop;
    if (saved?.width === actual.width && saved?.height === actual.height) break;
    if (attempt === 99)
      throw new Error(
        `Window size was not saved: actual ${JSON.stringify(actual)}, saved ${JSON.stringify(saved)}`,
      );
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  await floating.screenshot({ path: "test-results/desktop-project.png" });
  await main.getByRole("button", { name: "Edit layout", exact: true }).click();
  await main.getByRole("button", { name: "Add widget", exact: true }).click();
  await main
    .locator(".widget-picker")
    .getByRole("button", { name: /Notes A little room/ })
    .click();
  await main.getByRole("button", { name: "Done editing", exact: true }).click();
  snapshot = await until(main, (value) =>
    value.widgets.some((widget) => widget.widget_type === "notes"),
  );
  const notes = snapshot.widgets.find(
    (widget) => widget.widget_type === "notes",
  );
  await main
    .getByRole("button", { name: "Pin Notes to desktop", exact: true })
    .click();
  let notesWindow = await widgetPage(notes.id);
  assert.equal(
    await notesWindow.evaluate(
      (id) =>
        window.dashp.unpinWidget(id).then(
          () => false,
          () => true,
        ),
      card.id,
    ),
    true,
  );
  await notesWindow
    .getByLabel("Scratch pad notes", { exact: true })
    .fill("A note from my desktop");
  await until(
    main,
    (value) =>
      value.widgets.find((widget) => widget.id === notes.id)?.config.text ===
      "A note from my desktop",
  );
  await main.waitForFunction(
    () =>
      document.querySelector("textarea.scratchpad")?.value ===
      "A note from my desktop",
  );
  await notesWindow.screenshot({ path: "test-results/desktop-notes.png" });
  await closeDashboard();
  await notesWindow
    .getByLabel("Scratch pad notes", { exact: true })
    .fill("Saved with the dashboard closed");
  await until(
    main,
    (value) =>
      value.widgets.find((widget) => widget.id === notes.id)?.config.text ===
      "Saved with the dashboard closed",
  );
  await notesWindow
    .getByRole("button", { name: "Open dashboard", exact: true })
    .click();
  assert.equal(await dashboardVisible(), true);
  let serverPid;
  if (process.platform === "linux") {
    const serverScript = path.join(temporary, "stubborn-server.cjs");
    const pidFile = path.join(temporary, "server.pid");
    await writeFile(
      serverScript,
      'require("node:fs").writeFileSync(process.argv[2], String(process.pid)); process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);',
    );
    await main.evaluate(
      async ({ id, command }) => {
        await window.dashp.updateProject(id, { dev_server_command: command });
        await window.dashp.startServer(id);
      },
      {
        id: card.config.projectId,
        command: `"${process.execPath}" "${serverScript}" "${pidFile}"`,
      },
    );
    const { readFile } = await import("node:fs/promises");
    for (let i = 0; i < 100; i++) {
      try {
        serverPid = Number(await readFile(pidFile, "utf8"));
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    }
    assert.ok(serverPid);
  }
  const quit = application.waitForEvent("close");
  await notesWindow
    .getByRole("button", { name: "Quit dashP", exact: true })
    .click();
  if (serverPid) await application.evaluate(({ app }) => app.quit());
  await quit;
  application = null;
  if (serverPid) assert.throws(() => process.kill(serverPid, 0));
  const database = new DatabaseSync(
    path.join(profilePath, "data", "dashp.sqlite3"),
    { readOnly: true },
  );
  const persistedPlacement = JSON.parse(
    database
      .prepare("SELECT config_json FROM widgets WHERE id = ?")
      .get(card.id).config_json,
  ).desktop;
  database.close();
  assert.ok(
    persistedPlacement.width >= 300 && persistedPlacement.height >= 240,
  );
  main = await launch();
  floating = await widgetPage(card.id);
  notesWindow = await widgetPage(notes.id);
  await assertColors(main, "#c6a2ff", "#191324");
  await assertColors(floating, "#c6a2ff", "#191324");
  snapshot = await until(
    main,
    (value) =>
      value.widgets.filter((widget) => widget.config.desktop).length === 2,
  );
  assert.equal(
    snapshot.widgets.find((widget) => widget.id === notes.id).config.text,
    "Saved with the dashboard closed",
  );
  const restored = snapshot.widgets.find((widget) => widget.id === card.id)
    .config.desktop;
  if (capabilities.positioning) {
    assert.equal(restored.width, persistedPlacement.width);
    assert.equal(restored.height, persistedPlacement.height);
    assert.equal(restored.x, persistedPlacement.x);
    assert.equal(restored.y, persistedPlacement.y);
  }
  await notesWindow
    .getByRole("button", { name: "Remove from desktop", exact: true })
    .click();
  await until(
    main,
    (value) =>
      !value.widgets.find((widget) => widget.id === notes.id).config.desktop,
  );
  await floating
    .getByRole("button", { name: "Open dashboard", exact: true })
    .click();
  await revealDashboardWidget(main, notes.id);
  assert.equal(
    await main.getByLabel("Scratch pad notes", { exact: true }).inputValue(),
    "Saved with the dashboard closed",
  );
  await closeDashboard();
  await floating
    .getByRole("button", { name: "Remove from desktop", exact: true })
    .click();
  await until(
    main,
    (value) => !value.widgets.some((widget) => widget.config.desktop),
  );
  assert.equal(await dashboardVisible(), true);
  await revealDashboardWidget(main, card.id);
  await main
    .getByRole("button", { name: "Pin Project card to desktop", exact: true })
    .click();
  floating = await widgetPage(card.id);
  await main.getByRole("button", { name: "Edit layout", exact: true }).click();
  await main
    .locator(`[gs-id="${card.id}"]`)
    .getByRole("button", { name: "Remove Project card", exact: true })
    .click();
  await until(
    main,
    (value) => !value.widgets.some((widget) => widget.id === card.id),
  );
  if (!floating.isClosed())
    await floating.waitForEvent("close", { timeout: 5000 });
  assert.equal(
    (await main.evaluate(() => window.dashp.snapshot())).tasks.length,
    1,
  );
  await main.getByRole("button", { name: "Done editing", exact: true }).click();
  await main
    .getByRole("button", { name: "Desktop widgets", exact: true })
    .click();
  if (process.platform === "linux")
    await main.getByText("Floating widget windows", { exact: true }).click();
  await main
    .getByLabel("Desktop widget type", { exact: true })
    .selectOption("project");
  await main
    .getByLabel("Desktop widget project", { exact: true })
    .selectOption(card.config.projectId);
  await main
    .getByRole("button", { name: "Place on desktop", exact: true })
    .click();
  snapshot = await until(main, (value) => value.desktop_widgets.length === 1);
  const standalone = snapshot.desktop_widgets[0];
  let progressWidget = await widgetPage(standalone.id);
  await progressWidget.waitForFunction(
    () => innerWidth === 380 && innerHeight === 400,
  );
  assert.equal(await dashboardVisible(), false);
  assert.equal(await progressWidget.locator("nav, aside").count(), 0);
  assert.ok(!snapshot.widgets.some((widget) => widget.id === standalone.id));
  await progressWidget
    .getByRole("textbox", { name: "Quick task for desk-api", exact: true })
    .fill("Standalone desktop task");
  await progressWidget
    .getByRole("button", { name: "Add task to desk-api", exact: true })
    .click();
  await progressWidget
    .locator('[role=progressbar][aria-valuenow="50"]')
    .waitFor();
  await progressWidget
    .getByRole("button", { name: "Widget settings", exact: true })
    .click();
  await progressWidget
    .getByRole("checkbox", { name: "Use workspace colors", exact: true })
    .uncheck();
  await progressWidget
    .getByLabel("Widget accent hex", { exact: true })
    .fill("#ffb48b");
  await progressWidget
    .getByLabel("Widget background hex", { exact: true })
    .fill("#261913");
  await progressWidget.getByLabel("Widget width", { exact: true }).fill("420");
  await progressWidget.getByLabel("Widget height", { exact: true }).fill("420");
  await progressWidget
    .getByRole("button", { name: "Save widget settings", exact: true })
    .click();
  await assertColors(progressWidget, "#ffb48b", "#261913");
  await progressWidget.waitForFunction(
    () => innerWidth === 420 && innerHeight === 420,
  );
  await assertColors(main, "#c6a2ff", "#191324");
  await progressWidget.screenshot({
    path: "test-results/standalone-progress-widget.png",
  });
  assert.equal(
    await progressWidget.evaluate(() =>
      window.dashp.addDesktopWidget("overall", {}).then(
        () => false,
        () => true,
      ),
    ),
    true,
  );
  await main.evaluate(async () => {
    const snapshot = await window.dashp.snapshot();
    await window.dashp.resetLayout(snapshot.dashboards[0].id);
  });
  assert.equal(progressWidget.isClosed(), false);
  await progressWidget
    .getByRole("button", { name: "Open dashboard", exact: true })
    .click();
  assert.equal(await dashboardVisible(), true);
  await main
    .getByRole("button", { name: "Desktop widgets", exact: true })
    .click();
  if (process.platform === "linux")
    await main.getByText("Floating widget windows", { exact: true }).click();
  await main
    .getByLabel("Desktop widget type", { exact: true })
    .selectOption("overall");
  await main
    .getByRole("button", { name: "Place on desktop", exact: true })
    .click();
  snapshot = await until(main, (value) => value.desktop_widgets.length === 2);
  const summary = snapshot.desktop_widgets.find(
    (widget) => widget.widget_type === "overall",
  );
  let summaryWidget = await widgetPage(summary.id);
  await assertColors(summaryWidget, "#c6a2ff", "#191324");
  assert.equal(await dashboardVisible(), false);
  const closeStandalone = application.waitForEvent("close");
  await progressWidget
    .getByRole("button", { name: "Quit dashP", exact: true })
    .click();
  await closeStandalone;
  application = null;
  main = await launch();
  progressWidget = await widgetPage(standalone.id);
  summaryWidget = await widgetPage(summary.id);
  assert.equal(await dashboardVisible(), false);
  await assertColors(progressWidget, "#ffb48b", "#261913");
  await assertColors(summaryWidget, "#c6a2ff", "#191324");
  await progressWidget
    .locator('[role=progressbar][aria-valuenow="50"]')
    .waitFor();
  await progressWidget
    .getByRole("button", { name: "Remove from desktop", exact: true })
    .click();
  await until(main, (value) => value.desktop_widgets.length === 1);
  assert.equal(await dashboardVisible(), false);
  await summaryWidget
    .getByRole("button", { name: "Remove from desktop", exact: true })
    .click();
  await until(main, (value) => value.desktop_widgets.length === 0);
  assert.equal(await dashboardVisible(), true);
  assert.equal(
    (await main.evaluate(() => window.dashp.snapshot())).tasks.length,
    2,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: standalone project/overall desktop widgets, per-widget colors, hidden-dashboard restart, board independence, floating pins, color controls/presets/reset/validation, live appearance/task/note sharing, IPC permissions, geometry persistence, quit/restart restoration, removal, and orphan-window cleanup.",
  );
} catch (error) {
  if (application)
    for (const [index, page] of application.windows().entries()) {
      try {
        await page.screenshot({
          path: `test-results/desktop-failure-${index}.png`,
        });
      } catch {}
    }
  throw error;
} finally {
  if (application) await application.close();
  await rm(temporary, { recursive: true, force: true });
}
