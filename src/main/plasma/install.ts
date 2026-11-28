import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execute = promisify(execFile);
export const PLASMA_ID = "local.dashp.projects";
export const addWidgetScript = `
var desktop = desktopForScreen(0);
if (!desktop) throw new Error("No desktop is available");
var existing = desktop.widgets("${PLASMA_ID}");
if (existing.length) { print("dashp-present:" + existing[0].id); }
else {
  var screen = screenGeometry(desktop.screen);
  var width = Math.min(310, screen.width - 40), height = Math.min(330, screen.height - 120);
  var x = Math.max(20, screen.width - width - 30), y = 80;
  var widgets = desktop.widgets();
  for (var attempt = 0; attempt < 20; attempt++) {
    var occupied = false;
    for (var i = 0; i < widgets.length; i++) {
      var rect = widgets[i].geometry;
      if (x < rect.x + rect.width && x + width > rect.x && y < rect.y + rect.height && y + height > rect.y) occupied = true;
    }
    if (!occupied) break;
    x -= width + 20;
    if (x < 20) { x = Math.max(20, screen.width - width - 30); y += height + 20; }
    if (y + height > screen.height - 30) { x = 30; y = 80; break; }
  }
  var widget = desktop.addWidget("${PLASMA_ID}", x, y, width, height);
  if (!widget) throw new Error("Plasma could not create the widget");
  print("dashp-added:" + widget.id);
}`;

export async function installPlasmaWidget(
  folder: string,
  installed: boolean,
  run: (
    file: string,
    args: string[],
    options: { timeout: number; maxBuffer: number },
  ) => Promise<{ stdout: string }> = execute,
) {
  try {
    await run(
      "kpackagetool6",
      [
        "--type",
        "Plasma/Applet",
        installed ? "--upgrade" : "--install",
        folder,
      ],
      { timeout: 15000, maxBuffer: 256000 },
    );
  } catch (error) {
    throw new Error(
      `Could not install the desktop widget. KDE Plasma 6 and kpackagetool6 are required. ${(error as Error).message}`,
    );
  }
  for (const command of [
    "qdbus6",
    "qdbus-qt6",
    "qdbus",
    "/usr/lib64/qt6/bin/qdbus",
  ]) {
    try {
      const result = await run(
        command,
        [
          "org.kde.plasmashell",
          "/PlasmaShell",
          "org.kde.PlasmaShell.evaluateScript",
          addWidgetScript,
        ],
        { timeout: 8000, maxBuffer: 256000 },
      );
      if (/dashp-(added|present):\d+/.test(result.stdout))
        return {
          added: true,
          message:
            "dashP is on your desktop. Right-click the widget to configure its view and colors; use desktop Edit Mode to move or resize it.",
        };
    } catch {
      /* The native Add Widgets flow remains available on restricted desktops. */
    }
  }
  return {
    added: false,
    message:
      "Installed. Right-click an empty part of your desktop → Add Widgets → search dashP → drag dashP Projects onto the wallpaper.",
  };
}
