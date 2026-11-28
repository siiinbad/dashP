import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { Tile, TileDisplay } from "../src/shared/tiles";
import {
  bounds,
  fits,
  move,
  pixels,
  resize,
  restore,
  overlap,
} from "../src/main/tiles/geometry";
import { TileStorage } from "../src/main/tiles/storage";
import { launchCommand, setAutostart } from "../src/main/tiles/autostart";
import { configureKde, kdeRuleValues } from "../src/main/tiles/platform/kde.js";
import {
  createWindowsLayer,
  findWorker,
} from "../src/main/tiles/platform/windows.js";
const display: TileDisplay = {
  id: "main",
  x: -960,
  y: 30,
  width: 960,
  height: 960,
};
const available = (command: string) =>
  (process.env.PATH ?? "")
    .split(path.delimiter)
    .some((directory) => existsSync(path.join(directory, command)));
const tile = (change: Partial<Tile> = {}): Tile => ({
  id: randomUUID(),
  type: "overall",
  cols: 1,
  rows: 1,
  col: 0,
  row: 0,
  displayId: "main",
  ...change,
});

test("tile grid snaps on negative-origin displays and prevents collisions", () => {
  assert.equal(pixels(1), 150);
  assert.equal(pixels(6), 950);
  const a = tile(),
    other = tile({ col: 2 });
  assert.deepEqual(bounds(a, display), {
    x: -960,
    y: 30,
    width: 150,
    height: 150,
  });
  assert.equal(move(a, -800, 30, display, [a, other]).col, 1);
  assert.deepEqual(move(a, -640, 30, display, [a, other]), a);
  const clamped = move(a, 9999, -9999, display, [a]);
  assert.equal(clamped.col, 5);
  assert.equal(clamped.row, 0);
  assert.ok(fits(clamped, display, []));
});
test("eight resize handles clamp to largest valid area and anchor opposite edges", () => {
  const a = tile({ cols: 2, rows: 2, col: 2, row: 2 }),
    blocker = tile({ cols: 2, rows: 6, col: 4 });
  const grown = resize(a, "se", 4, 4, display, [a, blocker]);
  assert.equal(grown.cols, 2);
  assert.equal(grown.rows, 4);
  assert.ok(!overlap(grown, blocker));
  const west = resize(a, "nw", -1, -1, display, [a]);
  assert.deepEqual([west.col, west.row, west.cols, west.rows], [1, 1, 3, 3]);
  for (const edge of ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const) {
    const value = resize(a, edge, 100, 100, display, [a, blocker]);
    assert.ok(fits(value, display, [a, blocker]));
  }
});
test("missing monitors relocate to primary first free cell; full monitors preserve parked tiles", () => {
  const a = tile(),
    b = tile({ displayId: "unplugged", col: 99, row: 99 });
  const restored = restore([a, b], [display], "main");
  assert.equal(restored.placed[1].col, 1);
  assert.equal(restored.placed[1].displayId, "main");
  const full = tile({ cols: 6, rows: 6 });
  const crowded = restore([full, b], [display], "main");
  assert.equal(crowded.parked[0].id, b.id);
  assert.equal(
    restore([a], [{ ...display, width: 50 }], "main").parked.length,
    1,
  );
});
test("tiles.json persists independently, rejects invalid edits, and backs up corrupt bytes", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "dashp-tiles-store-"));
  try {
    const notices: string[] = [],
      storage = new TileStorage(folder, (message) => notices.push(message));
    assert.equal(storage.value.startOnLogin, false);
    storage.save({
      ...storage.value,
      tiles: [tile({ colors: { accent: "#123456" } })],
    });
    assert.deepEqual(new TileStorage(folder, () => {}).value, storage.value);
    const prior = storage.value;
    assert.throws(() => storage.save({ ...prior, tiles: [tile({ cols: 7 })] }));
    assert.deepEqual(storage.value, prior);
    await writeFile(storage.filename, "broken JSON");
    assert.throws(() => storage.reload());
    assert.deepEqual(storage.value, prior);
    const recovered = new TileStorage(folder, (message) =>
      notices.push(message),
    );
    assert.equal(recovered.value.tiles.length, 0);
    assert.equal(notices.length, 1);
    const backup = (await readdir(folder)).find((name) =>
      name.includes(".corrupt-"),
    )!;
    assert.equal(
      await readFile(path.join(folder, backup), "utf8"),
      "broken JSON",
    );
    const newer = JSON.stringify({ version: 2, tiles: [] });
    await writeFile(storage.filename, newer);
    const unsupported = new TileStorage(folder, () => {});
    assert.throws(
      () => unsupported.save(unsupported.value),
      /Newer tile layout/,
    );
    assert.equal(await readFile(storage.filename, "utf8"), newer);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
test("autostart uses tiles-only, honors AppImage path, and leaves foreign entries intact", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "dashp-startup-"));
  const calls: unknown[] = [];
  const app = {
    isPackaged: true,
    getAppPath: () => "/tmp/dashp",
    setLoginItemSettings: (value: unknown) => calls.push(value),
  };
  try {
    const command = launchCommand(
      app,
      "/usr/bin/dashp",
      '/tmp/My % App $".AppImage',
    );
    assert.ok(command.args.includes("--tiles-only"));
    await setAutostart(true, app as any, folder, "linux", command);
    const filename = path.join(folder, "autostart/dashp.desktop");
    const text = await readFile(filename, "utf8");
    assert.match(text, /--tiles-only/);
    assert.match(text, /%%/);
    if (process.platform === "linux" && available("desktop-file-validate"))
      await promisify(execFile)("desktop-file-validate", [filename]);
    await setAutostart(false, app as any, folder, "linux", command);
    await assert.rejects(readFile(filename));
    await writeFile(filename, "[Desktop Entry]\nName=Someone else\n");
    await assert.rejects(
      setAutostart(true, app as any, folder, "linux", command),
      /left intact/,
    );
    await setAutostart(true, app as any, folder, "win32", command);
    assert.deepEqual(calls[0], {
      openAtLogin: true,
      path: command.path,
      args: command.args,
      name: "dashP Tiles",
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
test("KDE writes only its own rule, preserves registration, and switches focus policy", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "dashp-kwin-"));
  const file = path.join(folder, "kwinrulesrc");
  const original =
    "[General]\ncount=1\nrules=personal\nOrder=personal\n\n[personal]\nDescription=Keep this rule\nabove=true\n";
  await writeFile(file, original);
  const run = async (command: string, args: string[], options: any) => {
    if (command.includes("qdbus")) return { stdout: "", stderr: "" };
    return promisify(execFile)(command, args, options);
  };
  try {
    if (process.platform === "linux" && available("kwriteconfig6")) {
      await configureKde(folder, false, run);
      const bytes = await readFile(file, "utf8");
      assert.match(
        bytes,
        /\[personal\]\nDescription=Keep this rule\nabove=true/,
      );
      assert.match(bytes, /Order=dashp-desktop-tiles-v1,personal/);
      assert.match(bytes, /acceptfocus=false/);
      assert.match(bytes, /belowrule=2/);
      assert.doesNotMatch(bytes, /position=/);
      assert.equal(
        (await readdir(folder)).filter((name) => name.includes("backup"))
          .length,
        1,
      );
      await configureKde(folder, true, run);
      assert.match(await readFile(file, "utf8"), /acceptfocus=true/);
    }
    assert.equal(kdeRuleValues(false).belowrule, 2);
    await assert.rejects(
      configureKde(folder, false, async () => {
        throw Object.assign(new Error("not installed"), { code: "ENOENT" });
      }),
      /manual|Window Rules|kwriteconfig/,
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
test("Windows attaches behind icons, restores edit focus, and falls back when Explorer is missing", () => {
  const calls: any[] = [];
  let parent: any = null,
    available = true;
  const api = {
    address: (pointer: any) =>
      pointer === null
        ? 0n
        : typeof pointer === "object"
          ? pointer.value
          : pointer,
    find: () => (available ? 1n : null),
    child: (p: any, after: any, name: string) =>
      name === "SHELLDLL_DefView" && p === 2n
        ? 3n
        : name === "WorkerW" && after === 2n
          ? 4n
          : null,
    enumerate: (fn: (hwnd: bigint) => number) => fn(2n),
    message: () => 0,
    valid: () => true,
    style: (_h: any, index: number) => (index === -16 ? 0x80000000n : 0x80000n),
    setStyle: (...args: any[]) => calls.push(["style", ...args]),
    getParent: () => (parent === null ? null : { value: parent }),
    parent: (_h: any, p: any) => {
      parent = p;
      calls.push(["parent", p]);
    },
    clearError: () => {},
    error: () => 0,
    position: (...args: any[]) => {
      calls.push(["position", ...args]);
      return 1;
    },
    screenToClient: (_h: any, point: any) => {
      point.x -= 10;
      point.y -= 20;
      return 1;
    },
  };
  assert.equal(findWorker(api), 4n);
  const warnings: string[] = [],
    layer = createWindowsLayer(
      (message: string) => warnings.push(message),
      api,
    );
  const handle = Buffer.alloc(8);
  handle.writeBigUInt64LE(10n);
  const rectangle = { x: 100, y: 200, width: 150, height: 310 };
  assert.equal(layer.attach(handle, rectangle, false), true);
  assert.equal(parent, 4n);
  assert.equal(layer.attach(handle, rectangle, false), true);
  assert.equal(
    calls.filter((call) => call[0] === "parent").length,
    1,
    "opaque pointers with equal addresses do not reparent repeatedly",
  );
  assert.ok(
    calls.some(
      (call) => call[0] === "style" && call[2] === -20 && call[3] & 0x80000n,
    ),
    "preserves WS_EX_LAYERED",
  );
  assert.ok(
    calls.some(
      (call) => call[0] === "position" && call[3] === 90 && call[4] === 180,
    ),
  );
  assert.equal(layer.attach(handle, rectangle, true), true);
  assert.equal(parent, null);
  available = false;
  assert.equal(layer.attach(handle, rectangle, false), false);
  assert.match(warnings[0], /bottom-most fallback/);
});
