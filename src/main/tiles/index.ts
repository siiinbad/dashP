import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  Tray,
  type IpcMainInvokeEvent,
} from "electron";
import { watch, type FSWatcher } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Store } from "../database/connection";
import { desktopProjects } from "../../shared/desktop-projects";
import {
  tileTypes,
  type Tile,
  type TileDisplay,
  type TileEdge,
  type TileProjects,
  type TileState,
} from "../../shared/tiles";
import {
  bounds,
  capacity,
  firstFree,
  fits,
  move,
  PITCH,
  resize,
  restore,
} from "./geometry";
import { TileStorage } from "./storage";
import { themeColorsSchema } from "../../shared/validation";
import { configureKde, manualKdeSteps } from "./platform/kde.js";
import { createWindowsLayer } from "./platform/windows.js";
import { setAutostart } from "./autostart";

const uuid = z.string().uuid();
const edgeSchema = z.enum(["move", "n", "s", "e", "w", "ne", "nw", "se", "sw"]);
const saveSchema = z
  .object({
    id: uuid.optional(),
    type: z.enum(tileTypes),
    cols: z.number().int().min(1).max(6),
    rows: z.number().int().min(1).max(6),
    displayId: z.string().min(1).max(100),
    colors: themeColorsSchema.optional(),
    opaque: z.boolean().optional(),
  })
  .strict();
interface Gesture {
  id: string;
  edge: TileEdge;
  base: Tile;
  point: Electron.Point;
  preview: Tile;
}
export class Tiles {
  readonly storage: TileStorage;
  private entries = new Map<string, BrowserWindow>();
  private picker: BrowserWindow | null = null;
  private ghost: BrowserWindow | null = null;
  private tray: Tray | null = null;
  private gestureState: Gesture | null = null;
  private editing = false;
  private closed = false;
  private parked: string[] = [];
  private notices: string[] = [];
  private configured = false;
  private watchers: FSWatcher[] = [];
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private explorerTimer?: ReturnType<typeof setInterval>;
  private windowsLayer?: ReturnType<typeof createWindowsLayer>;
  private layered = new WeakSet<BrowserWindow>();
  private serial = Promise.resolve();
  private configDir =
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  constructor(
    private store: Store,
    private isDashboard: (event: IpcMainInvokeEvent) => boolean,
    private openDashboard: () => Promise<void>,
    private report: (error: unknown) => void,
    private nativeDesktop?: () => Promise<unknown>,
  ) {
    this.storage = new TileStorage(app.getPath("userData"), (message) =>
      this.notice(message),
    );
    this.register();
    this.tray = new Tray(
      nativeImage
        .createFromPath(path.join(__dirname, "../../resources/icon.png"))
        .resize({ width: 22, height: 22 }),
    );
    this.tray.setToolTip("dashP desktop tiles");
    this.tray.on("double-click", () => {
      void this.openDashboard().catch(this.report);
    });
    this.menu();
    if (!this.nativeDesktop) {
      screen.on("display-added", this.onDisplays);
      screen.on("display-removed", this.onDisplays);
      screen.on("display-metrics-changed", this.onDisplays);
      powerMonitor.on("resume", this.onResume);
    }
    this.watchFolder(app.getPath("userData"), (name) => {
      if (name === "tiles.json")
        this.debounce("layout", () => {
          if (this.nativeDesktop) return;
          if (this.storage.reload()) {
            this.normalize();
            this.reconcile();
            void this.prepare();
          }
        });
    });
    this.watchFolder(path.join(this.store.folder, "data"), (name) => {
      if (/^dashp\.sqlite3(?:-wal|-shm)?$/.test(name))
        this.debounce("data", () => this.dataChanged());
    });
    if (process.platform === "win32")
      this.explorerTimer = setInterval(() => this.recoverWindows(), 4000);
  }
  get size() {
    return this.entries.size;
  }
  get hasPicker() {
    return Boolean(this.picker && !this.picker.isDestroyed());
  }
  private queued<T>(action: () => Promise<T>) {
    const result = this.serial.then(action);
    this.serial = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  private notice(message: string) {
    if (this.notices.includes(message)) return;
    this.notices = [...this.notices.slice(-9), message];
    this.report(new Error(message));
    this.broadcast();
  }
  private debounce(key: string, action: () => void) {
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        if (!this.closed)
          try {
            action();
          } catch (error) {
            this.notice((error as Error).message);
          }
      }, 180),
    );
  }
  private watchFolder(folder: string, change: (name: string) => void) {
    try {
      this.watchers.push(
        watch(folder, (_event, name) => {
          if (name) change(String(name));
        }),
      );
    } catch (error) {
      this.notice(
        `Live tile file watching is unavailable: ${(error as Error).message}`,
      );
    }
  }
  displays(): TileDisplay[] {
    return screen
      .getAllDisplays()
      .map((display) => ({ id: String(display.id), ...display.workArea }));
  }
  state(): TileState {
    const settings = this.store.snapshot().settings;
    return {
      ...this.storage.value,
      editing: this.editing,
      displays: this.displays(),
      parked: this.parked,
      notices: this.notices,
      theme: settings.theme,
      colors: settings.colors[settings.theme],
    };
  }
  projects(): TileProjects {
    return desktopProjects(this.store.snapshot());
  }
  dataChanged() {
    for (const window of [...this.entries.values(), this.picker])
      if (window && !window.isDestroyed())
        window.webContents.send("projects-updated");
    this.broadcast();
  }
  private broadcast() {
    if (this.closed || !this.storage) return;
    const state = this.state();
    for (const window of BrowserWindow.getAllWindows())
      if (window !== this.ghost && !window.isDestroyed())
        window.webContents.send("tiles:state", state);
  }
  private idFor(webContentsId: number) {
    return [...this.entries].find(
      ([, window]) =>
        !window.isDestroyed() && window.webContents.id === webContentsId,
    )?.[0];
  }
  private menu() {
    if (this.nativeDesktop) {
      this.tray?.setContextMenu(
        Menu.buildFromTemplate([
          {
            label: "Add widget to desktop",
            click: () => {
              void this.nativeDesktop!()
                .then(() => this.openDashboard())
                .catch(this.report);
            },
          },
          {
            label: "Open dashboard",
            click: () => {
              void this.openDashboard().catch(this.report);
            },
          },
          { type: "separator" },
          { label: "Quit", click: () => app.quit() },
        ]),
      );
      return;
    }
    this.tray?.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: "Edit layout",
          type: "checkbox",
          checked: this.editing,
          click: (item) => {
            void this.queued(() => this.setEditing(item.checked)).catch(
              this.report,
            );
          },
        },
        {
          label: "Add tile",
          click: () => {
            void this.openPicker().catch(this.report);
          },
        },
        {
          label: "Open dashboard",
          click: () => {
            void this.openDashboard().catch(this.report);
          },
        },
        { type: "separator" },
        { label: "Quit", click: () => app.quit() },
      ]),
    );
  }
  async initialize() {
    if (this.nativeDesktop) {
      if (this.storage.value.startOnLogin) {
        try {
          await setAutostart(false, app, this.configDir);
          this.storage.save({ ...this.storage.value, startOnLogin: false });
        } catch (error) {
          this.notice(
            `Plasma restores the native widget itself. The previous dashP login entry could not be removed: ${(error as Error).message}`,
          );
        }
      }
      return;
    }
    if (this.storage.value.startOnLogin)
      try {
        await setAutostart(true, app, this.configDir);
      } catch (error) {
        this.notice(
          `Tiles could not be registered for login: ${(error as Error).message}`,
        );
      }
    await this.prepare();
    this.normalize();
    this.reconcile();
  }
  private async prepare() {
    if (
      process.platform !== "linux" ||
      this.configured ||
      !this.storage.value.tiles.length
    )
      return;
    this.configured = true;
    if (!app.isPackaged && app.commandLine.hasSwitch("tiles-test")) return;
    try {
      await configureKde(this.configDir, this.editing);
    } catch (error) {
      this.notice(`${(error as Error).message} ${manualKdeSteps}`);
    }
    if (!/KDE/i.test(process.env.XDG_CURRENT_DESKTOP ?? ""))
      this.notice(
        "This Linux desktop is not KDE Plasma. The KDE tile path is being used and is untested here.",
      );
  }
  private normalize() {
    const result = restore(
      this.storage.value.tiles,
      this.displays(),
      String(screen.getPrimaryDisplay().id),
    );
    this.parked = result.parked.map((tile) => tile.id);
    const updated = [...result.placed, ...result.parked];
    if (JSON.stringify(updated) !== JSON.stringify(this.storage.value.tiles))
      this.storage.save({ ...this.storage.value, tiles: updated });
    if (this.parked.length)
      this.notice(
        "There is not enough free desktop grid space for every tile. Hidden tiles are saved and will return when space is available.",
      );
  }
  private onDisplays = () =>
    this.debounce("displays", () => {
      this.cancelGesture();
      this.normalize();
      this.reconcile(true);
    });
  private onResume = () =>
    this.debounce("resume", () => {
      this.cancelGesture();
      this.normalize();
      this.reconcile(true);
      this.dataChanged();
    });
  private getDisplay(tile: Tile) {
    const display = this.displays().find(
      (display) => display.id === tile.displayId,
    );
    if (!display) throw new Error("Tile display is unavailable");
    return display;
  }
  private layer(
    window: BrowserWindow,
    rectangle: Electron.Rectangle,
    edit = this.editing,
  ) {
    if (window.isDestroyed()) return;
    if (process.platform === "win32") {
      try {
        this.windowsLayer ??= createWindowsLayer((message: string) =>
          this.notice(message),
        );
        if (!this.layered.has(window)) {
          const handle = window.getNativeWindowHandle(),
            layer = this.windowsLayer;
          this.layered.add(window);
          window.once("closed", () => layer.forget(handle));
        }
        this.windowsLayer.attach(
          window.getNativeWindowHandle(),
          screen.dipToScreenRect(window, rectangle),
          edit,
        );
      } catch (error) {
        window.setBounds(rectangle);
        window.setAlwaysOnTop(false);
        this.notice(
          `Windows native desktop support could not load. Tiles cannot be attached or lowered until koffi is available. ${(error as Error).message}`,
        );
      }
    } else {
      window.setBounds(rectangle);
      window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
    }
  }
  private secure(window: BrowserWindow) {
    window.setMenu(null);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.on("page-title-updated", (event) => event.preventDefault());
  }
  private options(
    rectangle: Electron.Rectangle,
    ghost = false,
  ): Electron.BrowserWindowConstructorOptions {
    return {
      ...rectangle,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      skipTaskbar: true,
      resizable: true,
      focusable: !ghost && this.editing,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      ...(process.platform === "linux" ? { type: "desktop" } : {}),
      title: ghost ? "dashP-tile ghost" : "dashP-tile",
      webPreferences: {
        preload: path.join(__dirname, "../preload/tiles.cjs"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        webviewTag: false,
        backgroundThrottling: false,
      },
    };
  }
  private create(tile: Tile) {
    const rectangle = bounds(tile, this.getDisplay(tile));
    const window = this.newTileWindow(rectangle, `dashP-tile:${tile.id}`);
    this.entries.set(tile.id, window);
    this.secure(window);
    window.once("ready-to-show", () => {
      if (!window.isDestroyed()) {
        window.showInactive();
        this.layer(window, rectangle);
      }
    });
    window.on("close", (event) => {
      if (!this.closed) {
        event.preventDefault();
        if (this.editing) this.remove(tile.id);
      }
    });
    window.on("closed", () => {
      if (this.entries.get(tile.id) === window) this.entries.delete(tile.id);
      if (!this.closed) this.debounce("recover", () => this.reconcile(true));
    });
    void window
      .loadFile(path.join(__dirname, "../renderer/index.html"), {
        query: { tile: tile.id },
      })
      .catch((error) => this.notice(`A tile could not open: ${error.message}`));
  }
  private newTileWindow(
    rectangle: Electron.Rectangle,
    title: string,
    ghost = false,
  ) {
    // Electron derives WM_CLASS from CHROME_DESKTOP, overriding Chromium's
    // --class flag. Limit that desktop identity to tile window construction.
    const previous = process.env.CHROME_DESKTOP;
    if (process.platform === "linux") app.setDesktopName("dashP-tile.desktop");
    try {
      return new BrowserWindow({ ...this.options(rectangle, ghost), title });
    } finally {
      if (process.platform === "linux") {
        if (previous) app.setDesktopName(previous);
        else delete process.env.CHROME_DESKTOP;
      }
    }
  }
  private reconcile(reattach = false) {
    if (this.closed) return;
    const active = this.visibleTiles();
    for (const [id, window] of this.entries)
      if (!active.some((tile) => tile.id === id)) {
        this.entries.delete(id);
        if (!window.isDestroyed()) window.destroy();
      }
    for (const tile of active) {
      let window = this.entries.get(tile.id);
      if (
        window &&
        !window.isDestroyed() &&
        process.platform === "win32" &&
        this.windowsLayer &&
        !this.windowsLayer.valid(window.getNativeWindowHandle())
      ) {
        this.entries.delete(tile.id);
        window.destroy();
        window = undefined;
      }
      if (!window || window.isDestroyed()) this.create(tile);
      else {
        window.setFocusable(this.editing);
        this.layer(window, bounds(tile, this.getDisplay(tile)));
        if (reattach) window.showInactive();
      }
    }
    this.broadcast();
    this.menu();
  }
  private visibleTiles() {
    return this.storage.value.tiles.filter(
      (tile) => !this.parked.includes(tile.id),
    );
  }
  private recoverWindows() {
    if (this.closed) return;
    this.reconcile(true);
  }
  async openPicker(id?: string) {
    if (this.nativeDesktop) {
      await this.nativeDesktop();
      return;
    }
    if (id && !this.storage.value.tiles.some((tile) => tile.id === id))
      throw new Error("Tile not found");
    if (this.picker && !this.picker.isDestroyed()) {
      this.picker.destroy();
      this.picker = null;
    }
    this.picker = new BrowserWindow({
      width: 480,
      height: 700,
      minWidth: 360,
      minHeight: 450,
      title: "dashP tile settings",
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "../preload/tiles.cjs"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    const picker = this.picker;
    this.secure(picker);
    picker.once("ready-to-show", () => picker.show());
    picker.on("closed", () => {
      if (this.picker === picker) this.picker = null;
    });
    await picker.loadFile(path.join(__dirname, "../renderer/index.html"), {
      query: { tilePicker: id ?? "new" },
    });
  }
  private async save(input: unknown) {
    const value = saveSchema.parse(input);
    if (!value.id && this.storage.value.tiles.length >= 32)
      throw new Error("Keep up to 32 tiles at a time");
    const display = this.displays().find(
      (display) => display.id === value.displayId,
    );
    if (!display) throw new Error("Choose an available display");
    const previous = value.id
      ? this.storage.value.tiles.find((tile) => tile.id === value.id)
      : undefined;
    if (value.id && !previous) throw new Error("Tile not found");
    const grid = capacity(display);
    const desired = {
      ...value,
      id: previous?.id ?? randomUUID(),
      col: previous?.col ?? 0,
      row: previous?.row ?? 0,
      cols: Math.min(value.cols, grid.cols),
      rows: Math.min(value.rows, grid.rows),
    };
    if (desired.cols < 1 || desired.rows < 1)
      throw new Error("This display has no complete 150px grid cell");
    const tile = fits(desired, display, this.visibleTiles())
      ? desired
      : firstFree(desired, display, this.visibleTiles());
    if (!tile)
      throw new Error(
        "No free area fits this size. Choose a smaller tile or move an existing tile.",
      );
    this.storage.save({
      ...this.storage.value,
      tiles: [
        ...this.storage.value.tiles.filter((item) => item.id !== tile.id),
        tile,
      ],
    });
    await this.prepare();
    this.normalize();
    this.reconcile();
    this.picker?.close();
  }
  private remove(id: string) {
    this.cancelGesture();
    this.storage.save({
      ...this.storage.value,
      tiles: this.storage.value.tiles.filter((tile) => tile.id !== id),
    });
    this.normalize();
    this.reconcile();
  }
  private async setEditing(value: boolean) {
    this.cancelGesture();
    if (
      process.platform === "linux" &&
      this.configured &&
      !(!app.isPackaged && app.commandLine.hasSwitch("tiles-test"))
    )
      try {
        await configureKde(this.configDir, value);
      } catch (error) {
        this.notice((error as Error).message);
      }
    this.editing = value;
    this.reconcile(true);
  }
  private startGesture(id: string, edge: TileEdge) {
    if (!this.editing) throw new Error("Use Edit layout in the tray first");
    this.cancelGesture();
    const tile = this.storage.value.tiles.find((tile) => tile.id === id);
    if (!tile) throw new Error("Tile not found");
    this.gestureState = {
      id,
      edge,
      base: { ...tile },
      preview: { ...tile },
      point: screen.getCursorScreenPoint(),
    };
    const rectangle = bounds(tile, this.getDisplay(tile));
    this.ghost = this.newTileWindow(rectangle, "dashP-tile ghost", true);
    this.secure(this.ghost);
    this.ghost.setIgnoreMouseEvents(true);
    const ghost = this.ghost;
    ghost.once("ready-to-show", () => {
      if (!ghost.isDestroyed() && this.gestureState) {
        ghost.showInactive();
        this.layer(
          ghost,
          bounds(
            this.gestureState.preview,
            this.getDisplay(this.gestureState.preview),
          ),
          false,
        );
      }
    });
    void ghost
      .loadFile(path.join(__dirname, "../renderer/index.html"), {
        query: { tileGhost: "1" },
      })
      .catch(this.report);
  }
  private previewGesture(id: string) {
    const gesture = this.gestureState;
    if (!gesture || gesture.id !== id) return;
    const cursor = screen.getCursorScreenPoint();
    const dx = cursor.x - gesture.point.x,
      dy = cursor.y - gesture.point.y;
    if (gesture.edge === "move") {
      const initial = bounds(gesture.base, this.getDisplay(gesture.base));
      const nativeDisplay = screen.getDisplayNearestPoint(cursor);
      const display = this.displays().find(
        (display) => display.id === String(nativeDisplay.id),
      )!;
      gesture.preview = move(
        gesture.base,
        initial.x + dx,
        initial.y + dy,
        display,
        this.visibleTiles(),
      );
    } else
      gesture.preview = resize(
        gesture.base,
        gesture.edge,
        Math.round(dx / PITCH),
        Math.round(dy / PITCH),
        this.getDisplay(gesture.base),
        this.visibleTiles(),
      );
    if (this.ghost && !this.ghost.isDestroyed())
      this.layer(
        this.ghost,
        bounds(gesture.preview, this.getDisplay(gesture.preview)),
        false,
      );
  }
  private commitGesture(id: string) {
    this.previewGesture(id);
    const tile =
      this.gestureState?.id === id ? this.gestureState.preview : null;
    this.cancelGesture();
    if (tile && fits(tile, this.getDisplay(tile), this.visibleTiles())) {
      this.storage.save({
        ...this.storage.value,
        tiles: this.storage.value.tiles.map((item) =>
          item.id === id ? tile : item,
        ),
      });
      this.normalize();
      this.reconcile();
    }
  }
  private cancelGesture() {
    this.gestureState = null;
    this.ghost?.destroy();
    this.ghost = null;
  }
  private nudge(id: string, x: number, y: number, growing: boolean) {
    if (!this.editing) throw new Error("Use Edit layout in the tray first");
    const old = this.storage.value.tiles.find((tile) => tile.id === id);
    if (!old) throw new Error("Tile not found");
    const display = this.getDisplay(old),
      rectangle = bounds(old, display);
    const tile = growing
      ? resize(old, x ? "e" : "s", x, y, display, this.visibleTiles())
      : move(
          old,
          rectangle.x + x * PITCH,
          rectangle.y + y * PITCH,
          display,
          this.visibleTiles(),
        );
    this.storage.save({
      ...this.storage.value,
      tiles: this.storage.value.tiles.map((item) =>
        item.id === id ? tile : item,
      ),
    });
    this.normalize();
    this.reconcile();
  }
  private register() {
    const handle = (
      name: string,
      role: "read" | "control" | "tile",
      action: (event: IpcMainInvokeEvent, ...args: any[]) => unknown,
    ) =>
      ipcMain.handle(name, async (event, ...args) => {
        const own = this.idFor(event.sender.id),
          dashboard = this.isDashboard(event),
          picker = this.picker && event.sender === this.picker.webContents;
        if (
          event.senderFrame !== event.sender.mainFrame ||
          (!dashboard && !picker && !own)
        )
          throw new Error("Unauthorized tile request");
        if (role === "control" && !dashboard && !picker)
          throw new Error("Use the tray or dashboard for this action");
        if (role === "tile" && own && args[0] !== own)
          throw new Error("This action belongs to another tile");
        if (
          this.nativeDesktop &&
          ![
            "tiles:get-projects",
            "tiles:state",
            "tiles:picker",
            "tiles:dashboard",
            "tiles:quit",
          ].includes(name)
        )
          throw new Error(
            "Use desktop Edit Mode and the native widget's Configure menu on Plasma.",
          );
        try {
          return await action(event, ...args);
        } catch (error) {
          throw new Error(
            error instanceof z.ZodError
              ? error.issues.map((issue) => issue.message).join("; ")
              : (error as Error).message,
          );
        }
      });
    handle("tiles:get-projects", "read", () => this.projects());
    handle("tiles:state", "read", () => this.state());
    handle("tiles:picker", "tile", (_event, id) =>
      this.openPicker(uuid.optional().parse(id)),
    );
    handle("tiles:save", "control", (_event, value) =>
      this.queued(() => this.save(value)),
    );
    handle("tiles:remove", "tile", (_event, id) => {
      if (!this.editing) throw new Error("Use Edit layout first");
      this.remove(uuid.parse(id));
    });
    handle("tiles:edit", "control", (_event, value) =>
      this.queued(() => this.setEditing(z.boolean().parse(value))),
    );
    handle("tiles:gesture", "tile", (_event, id, phase, edge) => {
      const key = uuid.parse(id),
        step = z.enum(["start", "preview", "commit", "cancel"]).parse(phase);
      if (step === "start") this.startGesture(key, edgeSchema.parse(edge));
      else if (step === "preview") this.previewGesture(key);
      else if (step === "commit") this.commitGesture(key);
      else this.cancelGesture();
    });
    handle("tiles:nudge", "tile", (_event, id, x, y, growing) =>
      this.nudge(
        uuid.parse(id),
        z.number().int().min(-1).max(1).parse(x),
        z.number().int().min(-1).max(1).parse(y),
        z.boolean().parse(growing),
      ),
    );
    handle("tiles:autostart", "control", (_event, value) =>
      this.queued(async () => {
        const enabled = z.boolean().parse(value),
          prior = this.storage.value.startOnLogin;
        await setAutostart(enabled, app, this.configDir);
        try {
          this.storage.save({ ...this.storage.value, startOnLogin: enabled });
        } catch (error) {
          await setAutostart(prior, app, this.configDir);
          throw error;
        }
        this.broadcast();
      }),
    );
    handle("tiles:dashboard", "read", () => this.openDashboard());
    handle("tiles:quit", "control", () => {
      setImmediate(() => app.quit());
    });
  }
  async close() {
    this.closed = true;
    await this.serial;
    clearInterval(this.explorerTimer);
    for (const timer of this.timers.values()) clearTimeout(timer);
    for (const watcher of this.watchers) watcher.close();
    screen.removeListener("display-added", this.onDisplays);
    screen.removeListener("display-removed", this.onDisplays);
    screen.removeListener("display-metrics-changed", this.onDisplays);
    powerMonitor.removeListener("resume", this.onResume);
    this.cancelGesture();
    this.picker?.destroy();
    for (const window of this.entries.values())
      if (!window.isDestroyed()) window.destroy();
    this.entries.clear();
    this.tray?.destroy();
    // A forced-focus editing rule must not survive quitting.
    if (
      process.platform === "linux" &&
      this.editing &&
      this.configured &&
      !(!app.isPackaged && app.commandLine.hasSwitch("tiles-test"))
    )
      try {
        await configureKde(this.configDir, false);
      } catch (error) {
        this.report(error);
      }
  }
}
