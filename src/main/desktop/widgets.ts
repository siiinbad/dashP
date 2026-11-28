import { app, BrowserWindow, screen } from "electron";
import path from "node:path";
import type { Store } from "../database/connection";
import type {
  DesktopCapabilities,
  DesktopPlacement,
  Widget,
  DesktopWidgetType,
} from "../../shared/types";
import { fitDesktopBounds } from "./bounds";
import { palette } from "../../shared/appearance";

interface Entry {
  window: BrowserWindow;
  placement: DesktopPlacement;
  timer?: ReturnType<typeof setTimeout>;
}
export class DesktopWidgets {
  private entries = new Map<string, Entry>();
  readonly capabilities: DesktopCapabilities;
  constructor(
    private store: Store,
    private changed: () => void,
    private onEmpty: () => void,
    private quitting: () => boolean,
    private report: (error: unknown) => void,
  ) {
    const wayland =
      process.platform === "linux" &&
      (process.env.XDG_SESSION_TYPE === "wayland" ||
        Boolean(process.env.WAYLAND_DISPLAY)) &&
      app.commandLine.getSwitchValue("ozone-platform") !== "x11";
    this.capabilities = { positioning: !wayland, alwaysOnTop: !wayland };
    screen.on("display-removed", () => this.reconcile());
    screen.on("display-metrics-changed", () => this.reconcile());
  }
  windows() {
    return [...this.entries.values()].map((entry) => entry.window);
  }
  widgetForSender(webContentsId: number) {
    return [...this.entries].find(
      ([, entry]) => entry.window.webContents.id === webContentsId,
    )?.[0];
  }
  get size() {
    return this.entries.size;
  }
  private initialPlacement(type: string) {
    const area = screen.getPrimaryDisplay().workArea;
    const offset = (this.entries.size % 5) * 24;
    return fitDesktopBounds(
      {
        x: area.x + area.width - 404 - offset,
        y: area.y + 40 + offset,
        width: 380,
        height: type === "project" ? 400 : 320,
        alwaysOnTop: this.capabilities.alwaysOnTop,
      },
      this.workAreas(),
    );
  }
  add(type: DesktopWidgetType, config: unknown) {
    const item = this.store.addDesktopWidget(type, config, {
      ...this.initialPlacement(type),
      alwaysOnTop: false,
    });
    this.pin(item.id);
    return item.id;
  }
  pin(id: string) {
    const widget = this.store.getDesktopTarget(id);
    if (!widget.config.desktop) {
      this.store.setDesktopPlacement(
        id,
        this.initialPlacement(widget.widget_type),
      );
    }
    this.reconcile();
    const window = this.entries.get(id)?.window;
    if (window?.isMinimized()) window.restore();
    window?.show();
    window?.focus();
  }
  unpin(id: string) {
    this.store.setDesktopPlacement(id, null);
    this.reconcile();
  }
  setAlwaysOnTop(id: string, enabled: boolean) {
    if (!this.capabilities.alwaysOnTop)
      throw new Error(
        "Your desktop controls window stacking. Use its window menu to keep this widget above other windows.",
      );
    this.saveBounds(id);
    const widget = this.store.getDesktopTarget(id);
    if (!widget.config.desktop)
      throw new Error("This widget is not pinned to the desktop");
    this.store.setDesktopPlacement(id, {
      ...widget.config.desktop,
      alwaysOnTop: enabled,
    });
    this.reconcile();
  }
  private workAreas() {
    return screen.getAllDisplays().map((display) => display.workArea);
  }
  reconcile() {
    if (this.quitting()) return;
    const data = this.store.snapshot();
    const widgets = [
      ...data.widgets.filter((widget) => widget.config.desktop),
      ...data.desktop_widgets.map((item) => ({
        ...item,
        config: { ...item.config, desktop: item.placement },
      })),
    ];
    const before = this.entries.size;
    for (const [id, entry] of this.entries)
      if (!widgets.some((widget) => widget.id === id)) {
        clearTimeout(entry.timer);
        this.entries.delete(id);
        entry.window.destroy();
      }
    for (const widget of widgets) {
      const existing = this.entries.get(widget.id);
      const placement = fitDesktopBounds(
        widget.config.desktop!,
        this.workAreas(),
      );
      if (!existing) this.create(widget, placement);
      else if (
        JSON.stringify(existing.placement) !== JSON.stringify(placement)
      ) {
        existing.placement = placement;
        const fixed = data.desktop_widgets.some(
          (item) => item.id === widget.id,
        );
        if (fixed) {
          existing.window.setMinimumSize(300, 240);
          existing.window.setMaximumSize(2400, 1800);
        }
        if (this.capabilities.positioning) existing.window.setBounds(placement);
        else existing.window.setSize(placement.width, placement.height);
        if (fixed) {
          existing.window.setMinimumSize(placement.width, placement.height);
          existing.window.setMaximumSize(placement.width, placement.height);
        }
        if (this.capabilities.alwaysOnTop)
          existing.window.setAlwaysOnTop(placement.alwaysOnTop);
      }
    }
    if (before && !this.entries.size) this.onEmpty();
  }
  private create(
    widget: Pick<Widget, "id" | "widget_type" | "config">,
    placement: DesktopPlacement,
  ) {
    const data = this.store.snapshot();
    const settings = data.settings;
    const fixed = data.desktop_widgets.some((item) => item.id === widget.id);
    const window = new BrowserWindow({
      ...placement,
      alwaysOnTop: this.capabilities.alwaysOnTop && placement.alwaysOnTop,
      frame: false,
      resizable: !fixed,
      minWidth: fixed ? placement.width : 300,
      minHeight: fixed ? placement.height : 240,
      maxWidth: fixed ? placement.width : 2400,
      maxHeight: fixed ? placement.height : 1800,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      title: "dashP desktop widget",
      backgroundColor: palette(settings.theme, {
        ...settings.colors[settings.theme],
        ...widget.config.colors,
      })["--bg"],
      icon: path.join(__dirname, "../../resources/icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
        webviewTag: false,
      },
    });
    window.setMenu(null);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    const entry: Entry = { window, placement };
    this.entries.set(widget.id, entry);
    const schedule = () => {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => this.saveBounds(widget.id), 180);
    };
    window.on("move", schedule);
    window.on("resize", schedule);
    window.once("ready-to-show", () => window.showInactive());
    window.on("closed", () => {
      clearTimeout(entry.timer);
      if (this.quitting() || this.entries.get(widget.id) !== entry) return;
      this.entries.delete(widget.id);
      try {
        this.store.setDesktopPlacement(widget.id, null);
        this.changed();
      } catch (error) {
        this.report(error);
      }
      if (!this.entries.size) this.onEmpty();
    });
    void window
      .loadFile(path.join(__dirname, "../renderer/index.html"), {
        query: { desktopWidget: widget.id },
      })
      .catch((error) => {
        if (!window.isDestroyed()) this.report(error);
      });
  }
  private saveBounds(id: string) {
    const entry = this.entries.get(id);
    if (!entry || entry.window.isDestroyed()) return;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    try {
      const widget = this.store.getDesktopTarget(id);
      if (!widget.config.desktop) return;
      const bounds = entry.window.getBounds();
      const placement = {
        ...entry.placement,
        width: bounds.width,
        height: bounds.height,
        ...(this.capabilities.positioning ? { x: bounds.x, y: bounds.y } : {}),
      };
      if (JSON.stringify(placement) === JSON.stringify(widget.config.desktop))
        return;
      this.store.setDesktopPlacement(id, placement);
      entry.placement = placement;
      if (!this.quitting()) this.changed();
    } catch (error) {
      this.report(error);
    }
  }
  flush() {
    for (const id of this.entries.keys()) this.saveBounds(id);
  }
}
