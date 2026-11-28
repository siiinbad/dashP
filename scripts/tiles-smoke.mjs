import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
const temporary = await mkdtemp(path.join(os.tmpdir(), "dashp-tiles-ui-"));
const executable = process.env.DASHP_PACKAGED_EXECUTABLE;
if (executable && process.platform !== "linux")
  throw new Error("Packaged tile tests require Linux XDG profile isolation.");
const env = {
  ...process.env,
  DASHP_DATA_DIR: path.join(temporary, "app"),
  XDG_CONFIG_HOME: path.join(temporary, "config"),
};
delete env.ELECTRON_RUN_AS_NODE;
const errors = [];
let application, userData;
const wait = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
async function launch(only = false) {
  application = await electron.launch({
    executablePath: executable,
    args: [
      ...(executable ? [] : ["."]),
      ...(process.platform === "linux"
        ? ["--ozone-platform=x11", "--class=dashP-tile"]
        : []),
      "--tiles-test",
      "--legacy-desktop-tiles",
      ...(only ? ["--tiles-only"] : []),
    ],
    env,
    timeout: 45000,
  });
  userData = await application.evaluate(({ app }) => app.getPath("userData"));
  assert.ok(userData.startsWith(temporary), "Isolated tile profile required");
}
async function pageFor(key, value) {
  for (let i = 0; i < 150; i++) {
    const page = application
      .windows()
      .find((page) => new URL(page.url()).searchParams.get(key) === value);
    if (page) {
      await page.waitForLoadState("domcontentloaded");
      page.on("pageerror", (e) => errors.push(e.message));
      return page;
    }
    await wait();
  }
  throw new Error(`Missing ${key}=${value} window`);
}
async function state(page) {
  return page.evaluate(() => window.tiles.state());
}
async function add(main, type, cols = 1, rows = 1) {
  await main.evaluate(() => window.tiles.openPicker());
  const picker = await pageFor("tilePicker", "new");
  await picker.getByLabel("Tile type").selectOption(type);
  await picker.getByLabel("Tile columns").selectOption(String(cols));
  await picker.getByLabel("Tile rows").selectOption(String(rows));
  await picker.getByRole("button", { name: "Add tile", exact: true }).click();
  if (!picker.isClosed()) await picker.waitForEvent("close");
  const tiles = (await state(main)).tiles;
  const tile = tiles.at(-1),
    page = await pageFor("tile", tile.id);
  await page.locator(".desktop-tile").waitFor();
  return { tile, page };
}
async function save(main, tile, values) {
  await main.evaluate(
    ({ tile, values }) =>
      window.tiles.save({
        id: tile.id,
        type: tile.type,
        cols: tile.cols,
        rows: tile.rows,
        displayId: tile.displayId,
        ...values,
      }),
    { tile, values },
  );
}
try {
  await mkdir("test-results", { recursive: true });
  await launch();
  let main = await application.firstWindow();
  await main.getByRole("button", { name: /Choose.*folder/i }).waitFor();
  assert.equal((await state(main)).startOnLogin, false);
  const folder = path.join(temporary, "projects");
  await mkdir(path.join(folder, "api"), { recursive: true });
  await writeFile(path.join(folder, "api/package.json"), "{}");
  await main.evaluate(async (folder) => {
    await window.dashp.updateSettings({ projects_folder: folder });
    await window.dashp.rescan();
  }, folder);
  const project = await main.evaluate(
    async () => (await window.dashp.snapshot()).projects[0],
  );
  const longName =
    '<img src=x onerror="window.injected=true"> ' +
    "Project with long text ".repeat(5);
  await main.evaluate(
    async ({ id, name }) => {
      await window.dashp.updateProject(id, { name, status: "Active" });
      const task = await window.dashp.addTask(
        id,
        "<script>unsafe()</script> finish the offline tracker",
      );
      await window.dashp.addTask(id, "Second task");
      await window.dashp.updateTask(task.id, { done: true });
    },
    { id: project.id, name: longName },
  );
  const views = [];
  for (const type of ["clock", "overall", "projects", "next"])
    views.push(await add(main, type));
  for (const { tile, page } of views) {
    assert.equal(await page.evaluate(() => typeof window.dashp), "undefined");
    assert.equal(await page.evaluate(() => typeof window.require), "undefined");
    const settings = await application.evaluate(({ BrowserWindow }, id) => {
      const win = BrowserWindow.getAllWindows().find((win) =>
        win.webContents.getURL().includes(`tile=${id}`),
      );
      return {
        size: win.getSize(),
        focusable: win.isFocusable(),
        title: win.getTitle(),
        handle: win.getNativeWindowHandle().readUInt32LE(),
      };
    }, tile.id);
    assert.deepEqual(settings.size, [150, 150]);
    assert.equal(settings.focusable, false);
    assert.match(settings.title, /^dashP-tile:/);
    if (process.platform === "linux") {
      const { stdout } = await promisify(execFile)("xprop", [
        "-id",
        String(settings.handle),
        "_NET_WM_WINDOW_TYPE",
        "WM_CLASS",
      ]);
      assert.match(stdout, /_NET_WM_WINDOW_TYPE_DESKTOP/);
      assert.match(stdout, /dashP-tile/i);
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.equal(
      await page.locator("img, script:not([type=module])").count(),
      0,
    );
  }
  const clock = views[0].page;
  const time = await clock.locator("time").getAttribute("datetime");
  await clock.waitForFunction(
    (time) => document.querySelector("time")?.getAttribute("datetime") !== time,
    time,
  );
  await views[1].page.getByText("50%", { exact: true }).waitFor();
  await views[2].page.getByText(longName, { exact: true }).waitFor();
  assert.equal(await views[2].page.evaluate(() => window.injected), undefined);
  await main.evaluate(async (id) => {
    await window.dashp.updateProject(id, { progress_override: 73 });
  }, project.id);
  await views[1].page.getByText("73%", { exact: true }).waitFor();
  // External SQLite writes use the same existing data layer and trigger fs.watch refresh.
  const db = new DatabaseSync(path.join(userData, "data/dashp.sqlite3"));
  db.prepare("UPDATE projects SET progress_override=81 WHERE id=?").run(
    project.id,
  );
  db.close();
  await views[1].page.getByText("81%", { exact: true }).waitFor();
  await main.evaluate(() => window.tiles.edit(true));
  const first = views[0];
  await first.page
    .getByRole("button", { name: "Move tile", exact: true })
    .waitFor();
  await assert.rejects(
    first.page.evaluate((id) => window.tiles.remove(id), views[1].tile.id),
    /another tile/,
  );
  // Synthetic pointer input drives the HTML handles. Control the OS cursor sampler so CDP
  // events (which do not warp the real pointer) exercise the native snapped preview/commit.
  await application.evaluate(({ screen }) => {
    globalThis.originalCursor = screen.getCursorScreenPoint;
    globalThis.tileCursor = { x: 100, y: 100 };
    screen.getCursorScreenPoint = () => globalThis.tileCursor;
  });
  await first.page.mouse.move(30, 17);
  await first.page.mouse.down();
  await application.evaluate(() => {
    globalThis.tileCursor = { x: 100, y: 260 };
  });
  await first.page.mouse.move(40, 25);
  await wait(150);
  assert.ok(
    application.windows().some((page) => page.url().includes("tileGhost=")),
  );
  assert.equal(
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).row,
    0,
    "preview does not persist",
  );
  await first.page.mouse.up();
  for (
    let i = 0;
    i < 50 &&
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).row !==
      1;
    i++
  )
    await wait();
  assert.equal(
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).row,
    1,
  );
  await first.page.locator(".desktop-tile").focus();
  await first.page.keyboard.press("Shift+ArrowDown");
  for (
    let i = 0;
    i < 50 &&
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).rows !==
      2;
    i++
  )
    await wait();
  assert.equal(
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).rows,
    2,
  );
  await application.evaluate(() => {
    globalThis.tileCursor = { x: 100, y: 100 };
  });
  await first.page.mouse.move(147, 75);
  await first.page.mouse.down();
  await application.evaluate(() => {
    globalThis.tileCursor = { x: 260, y: 100 };
  });
  await first.page.mouse.move(145, 85);
  await wait(150);
  await first.page.mouse.up();
  for (
    let i = 0;
    i < 50 &&
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).cols !==
      2;
    i++
  )
    await wait();
  assert.equal(
    (await state(main)).tiles.find((tile) => tile.id === first.tile.id).cols,
    2,
    "HTML resize handle changes native tile span",
  );
  await application.evaluate(({ screen }) => {
    screen.getCursorScreenPoint = globalThis.originalCursor;
  });
  await main.evaluate(() => window.tiles.edit(false));
  await first.page
    .getByRole("button", { name: "Move tile", exact: true })
    .waitFor({ state: "detached" });
  // Free space for the largest display-constrained size, then test each view large.
  await main.evaluate(() => window.tiles.edit(true));
  for (const item of views.slice(1))
    await main.evaluate((id) => window.tiles.remove(id), item.tile.id);
  const screenSize = (await state(main)).displays[0];
  const cols = Math.min(6, Math.floor((screenSize.width + 10) / 160)),
    rows = Math.min(6, Math.floor((screenSize.height + 10) / 160));
  for (const size of [
    { cols, rows: 1 },
    { cols: 1, rows },
  ]) {
    await save(main, first.tile, { type: "clock", ...size });
    await wait(100);
    assert.equal(
      await first.page.evaluate(() => {
        const clock = document
            .querySelector(".tile-clock")
            .getBoundingClientRect(),
          time = document.querySelector("time").getBoundingClientRect();
        return (
          time.left >= clock.left &&
          time.right <= clock.right &&
          time.top >= clock.top &&
          time.bottom <= clock.bottom
        );
      }),
      true,
      "Clock fits a wide or tall tile",
    );
  }
  for (const type of ["clock", "overall", "projects", "next"]) {
    await save(main, first.tile, {
      type,
      cols,
      rows,
      colors: { accent: "#bfa7ff", background: "#191326" },
    });
    await wait(100);
    assert.equal(
      await first.page.evaluate(
        () =>
          document.querySelector(".tile-content").scrollWidth >
          document.querySelector(".tile-content").clientWidth,
      ),
      false,
    );
    await first.page.screenshot({ path: `test-results/tile-${type}.png` });
  }
  await main.evaluate(() => window.tiles.edit(false));
  await application.evaluate(({ BrowserWindow, screen, powerMonitor }, id) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes(`tile=${id}`))
      .setBounds({ x: 99999, y: 99999 });
    screen.emit("display-metrics-changed", {}, screen.getPrimaryDisplay(), [
      "workArea",
    ]);
    powerMonitor.emit("resume");
  }, first.tile.id);
  await wait(500);
  const rectangle = await application.evaluate(
    ({ BrowserWindow }, id) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().includes(`tile=${id}`))
        .getBounds(),
    first.tile.id,
  );
  assert.equal(rectangle.x, screenSize.x);
  assert.equal(rectangle.y, screenSize.y);
  if (process.platform === "linux") {
    await main.evaluate(() => window.tiles.autostart(true));
    assert.match(
      await readFile(
        path.join(temporary, "config/autostart/dashp.desktop"),
        "utf8",
      ),
      /--tiles-only/,
    );
    await main.evaluate(() => window.tiles.autostart(false));
  }
  const saved = JSON.parse(
    await readFile(path.join(userData, "tiles.json"), "utf8"),
  );
  await application.close();
  await launch(true);
  const restored = await pageFor("tile", first.tile.id);
  assert.equal(
    application.windows().some((page) => !new URL(page.url()).search),
    false,
    "tiles-only never creates dashboard",
  );
  assert.deepEqual((await state(restored)).tiles, saved.tiles);
  const binary =
    executable ||
    path.join(process.cwd(), "node_modules/electron/dist/electron");
  const child = spawn(
    binary,
    [
      ...(executable ? [] : ["."]),
      ...(process.platform === "linux"
        ? ["--ozone-platform=x11", "--class=dashP-tile"]
        : []),
      "--tiles-test",
    ],
    {
      env,
      stdio: "ignore",
    },
  );
  const exited = new Promise((resolve) => child.once("exit", resolve));
  for (
    let i = 0;
    i < 100 &&
    !application.windows().some((page) => !new URL(page.url()).search);
    i++
  )
    await wait();
  assert.ok(
    application.windows().some((page) => !new URL(page.url()).search),
    "second launch opens dashboard",
  );
  await exited;
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((win) => !new URL(win.webContents.getURL()).search)
      ?.close();
  });
  assert.ok(
    application.windows().some((page) => page.url().includes("tile=")),
    "tiles remain after dashboard close",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Desktop tiles passed: four responsive types, native desktop windows, live data, safe text, snapped ghost/commit, edit locking, colors, autostart registration, persistence, tiles-only, and second launch.",
  );
} finally {
  if (application) await application.close().catch(() => {});
  await rm(temporary, { recursive: true, force: true });
}
