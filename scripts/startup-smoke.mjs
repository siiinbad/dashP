import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const temporary = await mkdtemp(path.join(os.tmpdir(), "dashp-startup-"));
const env = {
  ...process.env,
  DASHP_DATA_DIR: path.join(temporary, "data"),
  XDG_CONFIG_HOME: path.join(temporary, "config"),
};
delete env.ELECTRON_RUN_AS_NODE;
let app;
const errors = [];
await mkdir("test-results", { recursive: true });
try {
  app = await electron.launch({ args: ["."], env, timeout: 45000 });
  const page = await app.firstWindow();
  page.on("pageerror", (error) => errors.push(error.message));
  await page
    .getByRole("button", { name: "Choose your projects folder" })
    .waitFor();
  const snapshot = await page.evaluate(() => window.dashp.snapshot());
  // Hold and fail real IPC responses in the test process, without adding app hooks.
  await app.evaluate(({ ipcMain }, saved) => {
    globalThis.startupSmoke = { snapshot: saved, mode: "hold", pending: [] };
    ipcMain.removeHandler("snapshot");
    ipcMain.handle("snapshot", async () => {
      const state = globalThis.startupSmoke;
      if (state.mode === "hold")
        await new Promise((resolve) => state.pending.push(resolve));
      if (state.mode === "error")
        throw new Error("Workspace temporarily unavailable");
      return state.snapshot;
    });
  }, snapshot);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.reload();
  const loading = page.getByRole("main", { name: "Opening dashP" });
  await loading.waitFor();
  assert.equal(await loading.getAttribute("aria-busy"), "true");
  assert.equal(
    await loading.getByRole("status").textContent(),
    "Opening your workspace…",
  );
  assert.equal(await loading.locator(".brand-mark svg").count(), 1);
  assert.equal(await loading.locator(".brand-mark svg path").count(), 2);
  assert.equal(
    await loading
      .locator(".brand-mark svg")
      .evaluate((svg) => svg.namespaceURI),
    "http://www.w3.org/2000/svg",
  );
  assert.equal(await loading.locator(".brand-mark img").count(), 0);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/loading.png" });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 640 });
  assert.equal(
    await loading
      .locator(".loading-dots span")
      .first()
      .evaluate((dot) => getComputedStyle(dot).animationName),
    "none",
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: "test-results/loading-narrow.png" });

  await app.evaluate(() => {
    const state = globalThis.startupSmoke;
    state.mode = "error";
    state.pending.splice(0).forEach((resolve) => resolve());
  });
  await loading.getByRole("alert").waitFor();
  assert.equal(await loading.getAttribute("aria-busy"), "false");
  assert.equal(
    await loading.getByRole("alert").textContent(),
    "Workspace temporarily unavailable",
  );
  assert.equal(await loading.locator(".loading-dots").count(), 0);
  await page.screenshot({ path: "test-results/loading-error.png" });

  await app.evaluate(() => {
    globalThis.startupSmoke.mode = "hold";
  });
  const retry = loading.getByRole("button", { name: "Try again" });
  await retry.focus();
  await retry.press("Enter");
  await loading.getByRole("status").waitFor();
  assert.equal(await loading.getAttribute("aria-busy"), "true");
  assert.equal(await loading.getByRole("alert").count(), 0);
  await app.evaluate(() => {
    const state = globalThis.startupSmoke;
    state.mode = "ready";
    state.pending.splice(0).forEach((resolve) => resolve());
  });
  await page
    .getByRole("button", { name: "Choose your projects folder" })
    .waitFor();
  assert.equal(await loading.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: SVG loading, narrow layout, reduced motion, failed startup, keyboard retry, and successful recovery.",
  );
} finally {
  if (app) await app.close();
  await rm(temporary, { recursive: true, force: true });
}
