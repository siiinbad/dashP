import { app, BrowserWindow, dialog, ipcMain, Menu, session } from "electron";
import {
  realpath,
  stat,
  readFile,
  writeFile,
  rename,
  mkdir,
  appendFile,
} from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Store } from "./database/connection";
import { discover } from "./scanner/discover";
import { Servers, openEditor } from "./launcher/servers";
import { settingsPatch, uuidSchema } from "../shared/validation";
import { desktopWidgetTypes, type ExportData } from "../shared/types";
import { z } from "zod";
import { DesktopWidgets } from "./desktop/widgets";
import { Tiles } from "./tiles";
import { PlasmaDesktop } from "./plasma/desktop";

app.setName("dashP");
if (
  process.platform === "linux" &&
  app.commandLine.hasSwitch("legacy-desktop-tiles")
) {
  // Recent Electron versions select Ozone before the main script runs. Keep
  // appendSwitch before ready, and relaunch once when the real argv lacks it.
  const hasX11 = process.argv.includes("--ozone-platform=x11");
  const hasClass = process.argv.includes("--class=dashP-tile");
  if (!hasX11 || !hasClass) {
    app.relaunch({
      ...(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : {}),
      args: [
        ...process.argv
          .slice(1)
          .filter(
            (arg) =>
              !arg.startsWith("--ozone-platform=") &&
              !arg.startsWith("--class="),
          ),
        "--ozone-platform=x11",
        "--class=dashP-tile",
      ],
    });
    app.exit(0);
  }
  app.commandLine.appendSwitch("ozone-platform", "x11");
  app.commandLine.appendSwitch("class", "dashP-tile");
}
const tilesOnly = app.commandLine.hasSwitch("tiles-only");
// No remote content, background Chromium services, telemetry, updater or network API.
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-sync");
app.commandLine.appendSwitch("disable-domain-reliability");
app.commandLine.appendSwitch("no-pings");
if (process.env.DASHP_DATA_DIR && !app.isPackaged)
  app.setPath("userData", path.resolve(process.env.DASHP_DATA_DIR));
let window: BrowserWindow | null = null;
let store: Store;
let desktop: DesktopWidgets | undefined;
let tiles: Tiles | undefined;
let plasma: PlasmaDesktop | undefined;
let closing = false;
let readyToQuit = false;
let scanning: Promise<{ warnings: string[] }> | null = null;
let scanState = { running: false, warnings: [] as string[] };
let pendingImport: { token: string; data: ExportData } | null = null;
const send = (channel: string, value?: unknown) => {
  for (const target of [window, ...(desktop?.windows() ?? [])]) {
    if (target && !target.isDestroyed())
      target.webContents.send(channel, value);
  }
};
function changed() {
  desktop?.reconcile();
  plasma?.publish();
  tiles?.dataChanged();
  send("changed");
}
async function showDashboard(projectId?: string) {
  if (!window || window.isDestroyed()) await createDashboard();
  if (!window) throw new Error("The dashboard is unavailable");
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (store.snapshot().settings.desktop_mode) {
    store.updateSettings({ desktop_mode: false });
    send("changed");
  }
  if (projectId) store.getProject(projectId);
  window.webContents.send("navigate", projectId ?? null);
}
function showDesktop() {
  if (!desktop?.size) throw new Error("Place a widget on the desktop first");
  store.updateSettings({ desktop_mode: true });
  send("changed");
  window?.hide();
}
const servers = new Servers((states) => send("servers-changed", states));
async function scan() {
  if (scanning) return scanning;
  const root = store.snapshot().settings.projects_folder;
  if (!root) return { warnings: [] };
  scanning = (async () => {
    scanState = { running: true, warnings: [] };
    send("scan", scanState);
    let warnings: string[];
    try {
      const result = await discover(root);
      if (store.snapshot().settings.projects_folder === root) {
        store.applyScan(root, result);
        changed();
      }
      warnings = result.warnings;
    } catch (e) {
      warnings = [
        `Could not scan your projects folder: ${(e as Error).message}. Your saved data is intact.`,
      ];
    }
    scanState = { running: false, warnings };
    send("scan", scanState);
    return { warnings };
  })().finally(() => {
    scanning = null;
  });
  return scanning;
}
function handle(
  channel: string,
  action: (...args: any[]) => unknown,
  mutate = false,
) {
  ipcMain.handle(channel, async (event, ...args) => {
    const isDashboard = window && event.sender === window.webContents;
    const desktopWidgetId = desktop?.widgetForSender(event.sender.id);
    if (
      (!isDashboard && !desktopWidgetId) ||
      event.senderFrame !== event.sender.mainFrame
    )
      throw new Error("Unauthorized request");
    if (!isDashboard) {
      const allowed = [
        "snapshot",
        "servers",
        "task-add",
        "task-update",
        "editor",
        "server-start",
        "server-stop",
        "widget-config",
        "desktop-config",
        "desktop-top",
        "desktop-unpin",
        "desktop-capabilities",
        "show-dashboard",
        "quit",
      ];
      if (!allowed.includes(channel))
        throw new Error("Open the dashboard to use this action");
      if (
        [
          "widget-config",
          "desktop-config",
          "desktop-top",
          "desktop-unpin",
        ].includes(channel) &&
        args[0] !== desktopWidgetId
      )
        throw new Error("This action belongs to another widget");
    }
    try {
      const value = await action(...args);
      if (mutate) changed();
      return value;
    } catch (e) {
      throw new Error(
        e instanceof z.ZodError
          ? e.issues
              .map((i) => `${i.path.join(".") || "Input"}: ${i.message}`)
              .join("; ")
          : (e as Error).message,
      );
    }
  });
}
async function chooseFolder() {
  const result = await dialog.showOpenDialog(window!, {
    title: "Choose your projects folder",
    properties: ["openDirectory"],
  });
  return result.canceled ? null : realpath(result.filePaths[0]);
}
function registerIPC() {
  handle(
    "plasma-status",
    () => plasma?.status() ?? { supported: false, installed: false },
  );
  handle("plasma-add", () => {
    if (!plasma)
      throw new Error("Native Plasma widgets require KDE Plasma 6 on Linux");
    return plasma.add();
  });
  handle(
    "desktop-add",
    (type, config) => {
      const id = desktop!.add(z.enum(desktopWidgetTypes).parse(type), config);
      showDesktop();
      return id;
    },
    true,
  );
  handle(
    "desktop-config",
    (id, config, size) =>
      store.updateDesktopWidget(uuidSchema.parse(id), config, size),
    true,
  );
  handle("show-desktop", showDesktop);
  handle("desktop-pin", (id) => desktop!.pin(uuidSchema.parse(id)), true);
  handle("desktop-unpin", (id) => desktop!.unpin(uuidSchema.parse(id)), true);
  handle(
    "desktop-top",
    (id, value) =>
      desktop!.setAlwaysOnTop(uuidSchema.parse(id), z.boolean().parse(value)),
    true,
  );
  handle(
    "widget-config",
    (id, value) => store.updateWidgetConfig(uuidSchema.parse(id), value),
    true,
  );
  handle("desktop-capabilities", () => desktop!.capabilities);
  handle("show-dashboard", (id) =>
    showDashboard(uuidSchema.optional().parse(id)),
  );
  handle("quit", () => {
    setImmediate(() => app.quit());
  });
  handle("snapshot", () => {
    setTimeout(() => send("scan", scanState), 0);
    return store.snapshot();
  });
  handle("choose-folder", chooseFolder);
  handle("rescan", scan);
  handle(
    "settings",
    async (input) => {
      const value = settingsPatch.parse(input);
      if (value.projects_folder) {
        value.projects_folder = await realpath(value.projects_folder);
        if (!(await stat(value.projects_folder)).isDirectory())
          throw new Error("Select a directory");
        // Finish a pending scan before changing the single discovery root.
        if (scanning) await scanning;
      }
      store.updateSettings(value);
    },
    true,
  );
  handle(
    "project",
    (id, value) => store.updateProject(uuidSchema.parse(id), value),
    true,
  );
  handle(
    "task-add",
    (id, title) => store.addTask(uuidSchema.parse(id), z.string().parse(title)),
    true,
  );
  handle(
    "task-update",
    (id, value) => store.updateTask(uuidSchema.parse(id), value),
    true,
  );
  handle("task-delete", (id) => store.deleteTask(uuidSchema.parse(id)), true);
  handle(
    "task-order",
    (id, ids) =>
      store.reorderTasks(
        uuidSchema.parse(id),
        z.array(uuidSchema).max(100000).parse(ids),
      ),
    true,
  );
  handle(
    "layout",
    (id, widgets) =>
      store.saveLayout(
        uuidSchema.parse(id),
        z.array(z.unknown()).max(100).parse(widgets),
      ),
    true,
  );
  handle("layout-reset", (id) => store.resetLayout(uuidSchema.parse(id)), true);
  handle(
    "dashboard-add",
    (name) => store.addDashboard(z.string().parse(name)),
    true,
  );
  handle("export", async () => {
    const result = await dialog.showSaveDialog(window!, {
      title: "Export dashP data",
      defaultPath: `dashP-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath) return false;
    const destination = /\.json$/i.test(result.filePath)
      ? result.filePath
      : `${result.filePath}.json`;
    const temp = `${destination}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(store.exportData(), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    await rename(temp, destination);
    return true;
  });
  handle("import-preview", async () => {
    const result = await dialog.showOpenDialog(window!, {
      title: "Import dashP data",
      filters: [{ name: "JSON", extensions: ["json"] }],
      properties: ["openFile"],
    });
    if (result.canceled) return null;
    const filename = result.filePaths[0];
    const fileInfo = await stat(filename);
    if (!fileInfo.isFile()) throw new Error("Choose a regular JSON file");
    if (fileInfo.size > 30 * 1024 * 1024)
      throw new Error("Import file exceeds 30 MB");
    const data = store.validateImport(
      JSON.parse(await readFile(filename, "utf8")),
    );
    const current = store.snapshot();
    const token = randomUUID();
    pendingImport = { token, data };
    return {
      token,
      projects: data.projects.length,
      tasks: data.tasks.length,
      conflicts: data.projects.filter((p) =>
        current.projects.some(
          (c) => c.id === p.id || c.path_key === p.path_key,
        ),
      ).length,
      sourceFolder: data.settings.projects_folder,
    };
  });
  handle(
    "import",
    async (token, mode, root) => {
      if (!pendingImport || pendingImport.token !== uuidSchema.parse(token))
        throw new Error("Choose an import file again");
      const importMode = z.enum(["merge", "replace"]).parse(mode);
      let targetRoot: string | undefined;
      if (root) {
        targetRoot = await realpath(z.string().max(4096).parse(root));
        if (!(await stat(targetRoot)).isDirectory())
          throw new Error("Select a directory");
      }
      if (scanning) await scanning;
      desktop?.flush();
      await servers.stopAll();
      await store.importData(pendingImport.data, importMode, targetRoot);
      pendingImport = null;
      void scan();
    },
    true,
  );
  handle("editor", (id) =>
    openEditor(
      store.getProject(uuidSchema.parse(id)),
      store.snapshot().settings.editor_command,
    ),
  );
  handle("server-start", (id) =>
    servers.start(store.getProject(uuidSchema.parse(id))),
  );
  handle("server-stop", (id) => servers.stop(uuidSchema.parse(id)));
  handle("servers", () => servers.list());
}
async function createDashboard(startOnDesktop = false) {
  window = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 760,
    minHeight: 560,
    title: "dashP",
    backgroundColor: "#0a0a0a",
    show: false,
    icon: path.join(__dirname, "../../resources/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      webviewTag: false,
    },
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "File",
        submenu: [
          {
            label: "Show dashboard",
            accelerator: "CmdOrCtrl+Shift+D",
            click: () => showDashboard(),
          },
          {
            label: "Show desktop widgets",
            click: () => {
              if (desktop?.size) showDesktop();
            },
          },
          { type: "separator" },
          { role: "quit", label: "Quit dashP" },
        ],
      },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { role: "togglefullscreen" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { role: "resetZoom" },
        ],
      },
    ]),
  );
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.on("close", (event) => {
    if (!closing && (desktop?.size || tiles?.size || tilesOnly)) {
      event.preventDefault();
      if (desktop?.size) showDesktop();
      else window?.hide();
    }
  });
  window.on("closed", () => {
    window = null;
  });
  window.once("ready-to-show", () => {
    if (!startOnDesktop) window?.show();
  });
  await window.loadFile(path.join(__dirname, "../renderer/index.html"));
}
async function logError(error: unknown) {
  try {
    const dir = path.join(app.getPath("userData"), "logs");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, "dashp.log");
    try {
      if ((await stat(file)).size > 256000)
        await rename(file, `${file}.previous`);
    } catch {}
    await appendFile(
      file,
      `${new Date().toISOString()} ${(error as Error)?.stack ?? String(error)}\n`,
    );
  } catch {}
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    void app
      .whenReady()
      .then(() => showDashboard())
      .catch(logError);
  });
  app.whenReady().then(async () => {
    try {
      store = await Store.open(app.getPath("userData"));
      desktop = new DesktopWidgets(
        store,
        changed,
        () => {
          if (window && !window.isVisible()) showDashboard();
        },
        () => closing,
        (error) => {
          void logError(error);
        },
      );
      session.defaultSession.webRequest.onBeforeRequest(
        {
          urls: [
            "http://*/*",
            "https://*/*",
            "ws://*/*",
            "wss://*/*",
            "ftp://*/*",
          ],
        },
        (_details, callback) => callback({ cancel: true }),
      );
      session.defaultSession.setPermissionRequestHandler(
        (_wc, _permission, callback) => callback(false),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      registerIPC();
      const initial = store.snapshot();
      const startOnDesktop =
        initial.settings.desktop_mode &&
        (initial.desktop_widgets.length > 0 ||
          initial.widgets.some((widget) => widget.config.desktop));
      if (process.platform === "linux")
        plasma = new PlasmaDesktop(store, (error) => {
          void logError(error);
        });
      tiles = new Tiles(
        store,
        (event) => Boolean(window && event.sender === window.webContents),
        () => showDashboard(),
        (error) => {
          void logError(error);
        },
        process.platform === "linux" &&
          !app.commandLine.hasSwitch("legacy-desktop-tiles")
          ? () => plasma!.add()
          : undefined,
      );
      await tiles.initialize();
      if (!tilesOnly) await createDashboard(startOnDesktop);
      desktop.reconcile();
      void scan();
    } catch (error) {
      await logError(error);
      dialog.showErrorBox(
        "dashP could not open",
        `${(error as Error).message}\n\nYour existing data has been preserved. Data folder: ${app.getPath("userData")}`,
      );
      app.quit();
    }
  });
  app.on("window-all-closed", () => {
    if (!closing && !tilesOnly && !tiles?.size && !tiles?.hasPicker) app.quit();
  });
  app.on("before-quit", (event) => {
    if (readyToQuit) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void (async () => {
      try {
        if (scanning) await scanning;
        desktop?.flush();
        await servers.stopAll();
        await tiles?.close();
        plasma?.close();
        store?.close();
      } finally {
        readyToQuit = true;
        app.quit();
      }
    })();
  });
  process.on("uncaughtException", (error) => {
    void logError(error);
    send("scan", {
      running: false,
      warnings: [
        `Unexpected error: ${error.message}. Restart dashP if the problem persists.`,
      ],
    });
  });
  process.on("unhandledRejection", (error) => {
    void logError(error);
  });
}
