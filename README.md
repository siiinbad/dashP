# dashP

<img src="resources/icon.png" alt="dashP logo" width="96" height="96" />

A personal, offline desktop dashboard for software projects. Choose one projects folder, add your own tasks, and arrange the widgets around the way you work. Progress comes only from task completion or an explicit override. Status never changes automatically.

The interface defaults to black and white, with sharp panels and monospace workspace labels. Both dark and light themes use neutral colors. Choose **Settings → Appearance → Monochrome** to restore the default palette, or pick a color preset. Existing custom colors are kept. In-app branding uses the supplied SVG directly, with a contrast-corrected accent and counters that match the surrounding surface. The logo and SVG favicon follow the active theme and custom colors, including individual desktop widget palettes. Appearance shows the adaptive logo in its live preview before you save.

The dashboard shows pages of widgets sized to the window. Use **Previous** and **Next** below the widgets to reach the rest of a board. Smaller or shorter windows show fewer widgets per page. **Edit layout** opens the saved board arrangement for dragging and resizing; **Pack widgets** closes unused space without changing notes or settings. Resizing the overview does not change the saved arrangement.

Settings is divided into **General**, **Appearance**, **Desktop**, **Data**, and **Privacy** tabs. Use the arrow keys to switch tabs. Draft preferences stay in place while switching categories, and each preference form has its own save button. Export and import are under **Data**.

## Build your own app

dashP is open source under the [MIT license](LICENSE). Distribution is through source: build your own installable file locally. CI checks the source without publishing or uploading installers.

Install Node.js 24 and npm on an x64 Linux or Windows machine. Clone this repository (or extract its source archive), open a terminal in the project folder, and run:

```sh
npm ci
npm run package
```

The command creates your file in `release/`: an `.AppImage` on Linux or an NSIS installer `.exe` on Windows. Run it to use dashP independently of the source folder. Building needs internet access for dependencies and packaging tools; the installed app works offline and needs no separate Node.js or npm installation. Build on the OS you intend to use. macOS and ARM installers are not currently supported.

For a Fedora RPM instead, install the `rpm-build` tool, then run:

```sh
npm run package:rpm
sudo dnf install ./release/dashp-1.5.1.x86_64.rpm
```

The RPM installs dashP in your application menu, its icon, a `dashp` command, and the bundled native Plasma widget. Open **dashP**, choose your projects folder, then use **Desktop widgets → Add to desktop** to place the included native widget. To update, obtain the newer source, run `npm ci`, rebuild your chosen package, and install it. Uninstall the RPM with `sudo dnf remove dashp`; your personal database, backups, and Plasma widget settings remain. Remove a placed widget using desktop Edit Mode when you no longer want it.

The package manager may obtain missing system libraries during installation; a Fedora KDE system normally already has them. The AppImage is a portable option. The Windows `.exe` is an installation wizard. See [package formats](#package-formats) for explicit build targets.

## Put dashP on the KDE desktop

Version 1.5 includes **dashP Projects**, a native Plasma 6 widget for the wallpaper, alongside your desktop icons.

1. Run dashP 1.5 and choose **Desktop widgets → Add to desktop**, or **Settings → Desktop → Add to desktop**. It installs the bundled widget and places it on the desktop. If your desktop blocks automatic placement, right-click empty wallpaper → **Add Widgets**, search **dashP Projects**, and drag it onto the wallpaper.
2. Right-click the widget → **Configure dashP Projects** to choose overall progress, one project, project list, next steps, or clock. Change the accent, background, and opacity there, or follow dashP's workspace colors.
3. Right-click the desktop → **Enter Edit Mode** to move, resize, or remove it. Plasma saves its size, position, view, and colors and restores it at login. You can add more instances through Add Widgets.

The native widget remains when dashP quits. No app autostart or Window Management rule is needed. Its last saved progress remains visible; run dashP 1.5 when editing projects so the widget receives fresh data. Normal application windows cover it; use your desktop's Show Desktop control to see the wallpaper. It belongs to the Plasma activity where it was placed.

To make your own standalone widget package, run `npm run package:plasma`. It creates `release/dashP-1.5.1.plasmoid`, which you can install through **Add Widgets → Get New Widgets → Install Widget From Local File**. For source development on KDE, `npm run install:plasma` installs and places the widget and publishes existing saved progress. It requires Node 24, KDE Plasma 6, `kpackagetool6`, and Plasma's `plasma5support` module. No custom native addon or network connection is used.

The app writes a read-only view of project names, statuses, effective percentages, next tasks, and colors to `userData/plasma-data.json` atomically with owner-only permissions. It reuses the dashboard's progress calculations. The widget reads that bounded local file every five seconds and keeps the last valid data on a read error. No commands come from project data. It never opens SQLite or runs the editor/dev server. Plasma stores the native widget's layout/settings in its normal desktop configuration; `tiles.json` is for the separate Electron tile feature. Existing JSON exports keep their previous format; Plasma layout settings are managed by Plasma.

Linux now uses this native widget by default, including on Wayland. It does not force XWayland, restore Electron tile windows, or create/reload KWin rules. The old 1.4 `tiles.json` is preserved. On its first native-widget launch, dashP disables its owned 1.4 tile autostart entry while preserving tile layouts. A foreign autostart entry is left intact and a notice is shown. An old KWin rule may remain from 1.4; it is unused by the native widget. Old floating widget windows remain available under **Desktop widgets → Floating widget windows**.

## Develop

Use Node.js 24 and npm on Linux or Windows. Installing dependencies and making installers need internet access; the installed app does not.

```sh
npm ci
npm run typecheck
npm test
npm start
```

`npm start` builds the local files and launches Electron. It does not run a web server. SQLite is supplied by Electron's bundled Node runtime through `node:sqlite`, so no separate database binary or C++ rebuild is needed. Run `npm install` after changing dependency versions.

Test discovery independently of the UI:

```sh
npm run scan -- /path/to/projects
```

On Windows, quote a path containing spaces. The scanner outputs JSON without writing to your projects.

## Use

- Select a directory containing project subfolders. Detection reads immediate marker names, and small Python dependency markers for Django detection. It never executes project files or inspects Git history.
- Open a project to add, edit, complete, reorder, or remove tasks. Set status, notes, pinned next task, a percentage override, and a server command in project settings, then save.
- Choose **Edit layout** to drag, resize, add, and remove widgets. Widget settings also offer numeric positions and dimensions for keyboard use. Layouts and scratch-pad notes save immediately.
- For a standalone desktop widget, open **Desktop widgets**, choose **Project progress**, select a project, and click **Place on desktop**. The dashboard hides and your progress stays on the desktop in a movable, compact widget. Overall progress and notes can also be placed directly. These widgets are independent of dashboard boards, so resetting a board keeps them.
- Use a desktop widget's **settings button** to change its project, width/height, or its own accent/background colors. Uncheck **Use workspace colors** to give it a separate palette. Standalone widgets use a fixed native size to keep desktop tiling rules from stretching them; change the size in their settings. The dashboard button opens the full app; closing the dashboard returns to your widgets. If you quit while using desktop mode, the next launch restores the widgets with the dashboard hidden. Removing the final widget reopens the dashboard. Hover over a widget or focus its controls to reveal the toolbar.
- Click a widget's **monitor icon** to pin it as a floating desktop window, or use **Desktop widgets** in the top bar to manage them. Drag its header, resize its edges, and use the pin control to keep it above other windows when supported. Up to 12 widgets can be open at once.
- Closing the dashboard hides it while desktop widgets are open. A floating widget's dashboard button brings it back. Its **X** removes only the desktop window; the dashboard widget and notes remain. Use **File → Quit dashP** or a floating widget's power button to quit. Pinned widgets restore when dashP starts again.
- Desktop widget state uses each widget's JSON configuration. Tasks and notes stay shared between the dashboard and floating windows. Exports include the desktop pin state and bounds.
- **Ctrl K** searches projects, **Ctrl N** adds a task, and **Esc** closes a dialog or returns from project details.
- Settings control theme, sorting, the editor command, and JSON export/import. Import offers merge or replace and a local folder mapping for moving between Linux and Windows.
- In **Settings → Appearance → Workspace colors**, choose a preset or set accent and background colors with the pickers or six-digit hex fields. The preview updates while editing; **Save preferences** applies the palette to the dashboard and all pinned widgets. Dark and light themes remember separate palettes. **Reset dark/light colors**, then save, restores the selected theme's defaults. Text and card shades adjust for readability. Colors are included in exports; merge keeps local preferences and replace restores exported preferences.
- The editor command defaults to `code`. Quote executable paths with spaces. Dev commands use bash on Linux and cmd on Windows. To use PowerShell, enter `powershell -NoProfile -Command "your command"` (or `pwsh` if installed). Commands run only when you press their launch button, in the project's folder.
- Servers have start/stop controls and a bounded, in-memory log in project details. Closing dashP stops managed server process trees. Detached/daemonized processes created by a custom command are outside this management; use foreground dev commands.

## Progress and discovery rules

Project progress is completed tasks / all tasks, unless an override is set. With neither tasks nor an override, the UI shows **No tasks yet**. Overall progress is the equal-weight average of effective percentages among present projects with known progress. Projects with no progress and missing folders do not contribute to that average. Due dates use local calendar dates, not UTC midnight conversions.

Marker priority is Flutter, Rust, Go, .NET, Java, PHP, Django, Node, Python, then Other for Git-only folders. Both `.git` directories and worktree `.git` files count. `.csproj`, `.sln`, and Gradle Kotlin files are supported. Symlinked project directories are skipped so discovery remains inside the selected directory. Folder renames appear as a new project plus a missing old project. A returning folder reuses its original record. Incomplete scans preserve existing missing flags. Switching roots preserves old projects as missing records.

Merge uses IDs, then mapped project paths to identify matches. Newer timestamps win and equal timestamps keep local records. It preserves local-only records and uses local preferences, except an explicitly mapped projects folder. Replace restores all exported records and preferences. Both modes run transactionally after creating a SQLite backup. Imported commands never run automatically. Imported projects start as missing until a successful scan confirms them. System-specific editor/server commands may need adjustment after moving OS.

## Local data and recovery

Data uses Electron's standard `userData` directory:

- Fedora: normally `~/.config/dashP/`
- Windows: normally `%APPDATA%/dashP/`

The database is `data/dashp.sqlite3`, backups are in `backups/`, and bounded diagnostics are in `logs/`. Backups are made before imports and schema migrations using SQLite's backup API. Corrupt databases are preserved and reported on startup rather than overwritten. Backups remain local; copy exports or backups to storage you control for protection from disk failure.

Version 1.2 upgrades the database to schema 2 to store theme colors, after saving a backup. Existing projects, tasks, layouts, and pins are preserved. Older JSON exports remain importable with default colors. Use the upgraded app to open a schema 2 database.

Version 1.3 upgrades to schema 3, with a backup before migration, to store standalone desktop widgets and the preferred desktop mode. Exports include these widgets, their individual colors, and bounds. Old exports remain importable; merge keeps newer matching records and local preferences, while replace restores the exported desktop setup. Use version 1.3 or later to open a schema 3 database.

To restore a database backup, close dashP completely, preserve the entire current data directory, move the current database and any `-wal`/`-shm` companions aside, then copy a selected backup to `data/dashp.sqlite3`. Launch dashP and rescan. Prefer JSON export/import for transferring between computers because it includes folder mapping.

For isolated development/testing only, set `DASHP_DATA_DIR` to a temporary directory. Packaged builds ignore this override.

## Package formats

```sh
npm run package            # choose the format for your current OS
npm run package:linux      # x64 AppImage
npm run package:rpm        # installable x64 Fedora RPM (requires rpm-build)
npm run package:windows    # x64 NSIS .exe
npm run package:plasma     # standalone Plasma 6 widget
```

Files appear in `release/`, which is ignored by version control. Ordinary `npm run build` only compiles the app; packaging is an explicit local action and never publishes. RPM builds use the native `rpmbuild` tool, avoiding a Ruby/FPM download. Install `rpm-build` on a Fedora build host (`rpm` on Debian/Ubuntu); it is not needed to run the installed app. Use Linux for Linux packaging and Windows for Windows packaging. `.github/workflows/build.yml` runs type checks, tests, and compilation on Linux and Windows without uploading binary artifacts or creating releases. Packages are unsigned. RPM installs to `/opt/dashP` and uses Electron’s desktop identity `dashp` for its menu entry/window association. The package homepage points to the bundled local README. No updater is included. Linux AppImage requires the host's AppImage/FUSE support, or can be extracted with `--appimage-extract` and launched with `AppRun`.

The supplied monogram is kept in `resources/icon.svg` and inlined in the app and startup screen. Its paths stay vector graphics at every display size. Native installer/OS icon files are generated from the same SVG as `resources/icon.png`; after editing the SVG, regenerate that PNG with `python3 scripts/icon.py` (requires ImageMagick). Normal builds use the checked-in native icon and do not need image conversion tools. The startup screen follows real workspace loading, supports reduced motion, and offers a retry if loading fails.

`npm run test:ui` exercises Electron with temporary folders and saves screenshots in `test-results/`. A Linux graphical session (or a configured virtual display) is required. Tests do not use your personal database. The Electron sandbox stays enabled in normal use.

`npm run test:startup` checks the SVG, loading and error states, keyboard retry, reduced motion, and narrow layouts using an isolated Electron profile. Run `npm run build` first.

`npm run test:desktop` checks floating windows, shared edits, permissions, hiding/reopening the dashboard, and restart restoration. On Linux, use `npm run test:desktop -- --packaged release/linux-unpacked/dashp` to exercise a packaged build with an isolated XDG profile.

The legacy 1.4 tile path forces the X11 backend on Linux, including XWayland inside Plasma Wayland sessions, to support desktop placement. It adds the switch before Electron is ready and, when needed, relaunches once with explicit process arguments because recent Electron versions select Ozone earlier. Version 1.5 uses native Plasma widgets on Linux; `npm start` uses the normal desktop backend. XWayland must be installed and available. See [Electron’s Linux window limitations](https://www.electronjs.org/docs/latest/api/browser-window/).

## Windows desktop tiles and the legacy Linux path (1.4)

On Linux, use the native Plasma widget described above. The remaining KDE/XWayland details describe version 1.4 and the explicit `--legacy-desktop-tiles` compatibility path; normal 1.5 startup does not use it.

Desktop tiles are separate from the existing dashboard grid and floating widgets. Open **Settings → Desktop → Add tile**, or right-click the dashP tray icon and choose **Add tile**. Choose Clock, Overall progress, Project list, or Next steps, a display, and a size. Each tile can follow workspace colors or use its own accent and background. **Solid background** is available for compositor transparency problems.

Use the tray’s **Edit layout** to unlock tiles. Drag the dotted grip to move, or use any edge/corner handle to resize. A dashed ghost shows the snapped destination; releasing commits it. Esc cancels a gesture. Focus a tile and use arrow keys to move one cell; Shift + arrows changes its size. The gear edits type, size, display, and colors; × removes the tile. Leave Edit layout to hide controls and lock focus. Normal windows cover locked tiles. The tray also offers **Open dashboard** and **Quit**.

Cells are 150 logical pixels with a 10-pixel gap: span size is `160 × span − 10`. Both axes allow 1–6 cells, constrained by the monitor’s work area, excluding panels/taskbars. Movement cannot overlap another tile. Resizing picks the largest available rectangle within the requested bounds, with the opposite edge anchored. There is a limit of 32 tiles. Clock updates each second and hides its date at small sizes; progress scales; project lists scroll and hide next-step lines when small; Next steps shows more unfinished tasks from Active projects as height grows. All project text is rendered as React text, never interpreted as HTML. Progress uses the dashboard’s existing task/override rules, including its exclusions for missing projects and projects without recorded progress.

Closing the dashboard leaves tiles and the tray running. **Settings → Desktop → Start tiles on login** is **off by default**. Enable it to restore saved tiles after signing in, with no dashboard window. It registers `--tiles-only` using Windows login-item settings or `$XDG_CONFIG_HOME/autostart/dashp.desktop` (normally `~/.config/autostart/dashp.desktop`). Disabling removes only dashP’s owned entry. Linux AppImage startup records the original AppImage path; keep the file at that path, or toggle startup off/on after moving it. A second launch opens the dashboard. Quit from the tray stops the process; the saved layout remains for the next launch. No app runs while the laptop is powered off.

Tiles save atomically to `userData/tiles.json`, independently of the existing SQLite schema. This includes type, spans, grid coordinates, display ID, colors, and startup preference. Corrupt JSON is preserved as a `.corrupt-*.bak` file and reported. Unknown newer formats and unreadable files are left intact. Keep a copy of `tiles.json` along with a database export when moving machines; the existing JSON import/export format for dashboard/floating widgets is unchanged. Quit before copying it, and leave startup off on the destination until paths have been checked. Missing displays relocate tiles to the primary display’s first free fitting cells. When no area fits, tiles remain saved but hidden until space is available. Display changes and resume re-clamp positions and restore native attachment. Dashboard writes and debounced SQLite file events refresh project views.

### KDE Plasma on Fedora

Tiles use transparent, frameless X11 desktop-type windows, including under Plasma Wayland via XWayland. Each has WM class `dashp-tile` and a title beginning `dashP-tile:`. Electron derives class from the desktop identity, so tile construction temporarily sets `CHROME_DESKTOP` as well as passing the requested `--class` switch. The dashboard and older floating windows keep their own class.

When the first tile is created/restored, dashP uses `kwriteconfig6` (or `kwriteconfig5`) to add **dashP desktop tiles** to `$XDG_CONFIG_HOME/kwinrulesrc`, normally `~/.config/kwinrulesrc`. A timestamped copy of the existing file is made first. It preserves unrelated groups and their ordering, adds its own class/title match, and forces Keep below, Skip taskbar, Skip pager, Skip switcher, No titlebar and frame, and All desktops. Accept focus is forced No while locked and Yes while editing; leaving edit mode or quitting restores No. No position or size is placed in the rule. KWin is reconfigured through `qdbus6`, `qdbus`, or Fedora’s `qdbus-qt6` equivalent.

To inspect or change it, open **System Settings → Window Management → Window Rules → dashP desktop tiles**. If writing/reloading fails, Settings and the tile picker show a notice with manual setup steps. Create a rule matching class `dashp-tile` exactly and title starting `dashP-tile`, apply the forced properties above, and apply changes. Allow focus while editing manually if automatic reload is unavailable. Other Linux desktops use this same KDE path and are untested; KWin rules cannot govern a different window manager. Removing dashP does not erase the rule or its backup; remove **dashP desktop tiles** there if no longer needed. [KDE’s window rule guide](https://docs.kde.org/stable_kf6/en/kwin/kcontrol/windowspecific/kwin-rule-editor.html) describes the controls.

### Windows 10/11

Only Windows loads `koffi`. Its bundled x64 N-API binary makes User32 calls without a custom compiled addon or a runtime download. The platform module asks Explorer to expose its wallpaper host, finds the WorkerW behind the icon view (including the Progman-child variant), changes WS_POPUP/WS_CHILD appropriately, and calls SetParent with the native tile handle. Coordinates convert from Electron logical units to physical screen/parent coordinates. Layered transparency is retained; tool-window/no-activate styles keep locked tiles out of taskbar/Alt+Tab. In edit mode, tiles temporarily detach above windows so their HTML handles can receive input, then reattach when locked. A periodic check, display events, and resume retry attachment after Explorer restarts and recreate native windows if necessary.

WorkerW discovery and Explorer’s message are **undocumented shell behavior** and may change between Windows builds or conflict with other wallpaper tools. Successful desktop attachment is intended to survive Win+D. If WorkerW or SetParent fails, native code lowers the top-level tile to bottom-most z-order and logs/shows a notice; this fallback cannot guarantee Win+D persistence. If the native library itself is missing, a separate notice explains that neither attachment nor native lowering is available. Restart Explorer/dashP and check the log if needed. Some graphics drivers/Windows builds render child transparency incorrectly: enable **Solid background** in that tile’s gear settings; it keeps the native window transparent but draws an opaque content surface. A dark/blank rectangle that persists may require a driver/compositor change; this release does not claim universal transparency or Show Desktop compatibility. [Microsoft’s SetParent documentation](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setparent) covers style and DPI constraints; WorkerW is not a supported public desktop-widget API.

### Test desktop tiles

`npm run test:tiles` uses a temporary profile and verifies the four types at 1×1 and the display-constrained maximum, native desktop type/class on Linux, ticking clock, escaped long text, live dashboard/SQLite updates, focus/edit controls, ghost-before-commit movement, keyboard resizing, colors, startup registration, persisted restore, tiles-only launch, and a second launch. Synthetic CDP pointer events do not move the real OS cursor, so the test controls the cursor sampler while checking the HTML gesture flow. The legacy tile test explicitly enables `--legacy-desktop-tiles` on Linux. Development tests bypass personal KWin rules; unit tests write rules to a temporary file using the real KDE writer. No personal project data or login setting is modified. Packaged Linux testing: `DASHP_PACKAGED_EXECUTABLE=release/linux-unpacked/dashp npm run test:tiles` uses a temporary XDG configuration and exercises rule writing too. Packaged tests are for Linux; Windows source tests skip actual login registration to protect the host and exercise its registration API in unit tests.

Manual acceptance on **both systems**:

1. Add each type at 1×1, 2×2, and the largest available size. Include long project/task names. Confirm text remains readable/scrollable, no content escapes the tile, the clock ticks, and a saved task/override updates progress.
2. Toggle Edit layout from the tray. Drag across grid boundaries and monitors; resize all eight handles into another tile and the work-area edges. Check the ghost, gaps, overlap prevention, Esc cancellation, keyboard arrows and Shift + arrows. Lock and confirm controls/focus disappear.
3. Cover tiles with normal windows, cycle Alt+Tab, and inspect the taskbar/pager. On KDE, use **Show Desktop** (often Meta+D) and switch virtual desktops. On Windows, press **Win+D** twice and switch virtual desktops; check locked tiles remain on the desktop. Windows virtual-desktop behavior depends on Explorer and is not otherwise overridden.
4. Enable Start tiles on login, quit, sign out/in (or reboot), and confirm tiles restore without the dashboard. Launch dashP again to open it, then close its dashboard and confirm tiles stay. Disable startup and verify it no longer runs at login.
5. Unplug/reconnect a monitor, change scale/resolution, and suspend/resume. Check relocation stays within work areas and data remains. On Windows restart **Windows Explorer** in Task Manager and verify reattachment or the explicit fallback notice. Check transparency and the solid-background workaround on the target GPU.

Linux source and packaged checks are run on Fedora KDE/XWayland. Windows native calls have simulated unit coverage and installer inspection; a real Windows 10/11 session is still required for WorkerW, Win+D, GPU/DPI, Explorer-restart, and login acceptance. Automatic test startup registration is removed before tests finish; actual reboot/suspend/hotplug acceptance remains manual.

## Architecture

`src/main` owns SQLite, scanning, dialogs, validation, backups, and process launching. `src/preload` exposes a narrow IPC API. `src/renderer` owns React screens and the locally bundled GridStack board. Shared types, validation, and progress rules are under `src/shared`. The initial SQL schema is in `src/main/database/schema.ts`; schema versions are tracked in `schema_migrations` and SQLite's `user_version`.

The renderer has no Node access, uses context isolation and sandboxing, and blocks remote connections through CSP and Electron request filtering. There are no accounts, analytics, cloud services, or update checks. Noto Sans fonts, icons, and libraries are bundled locally. The font's SIL Open Font License is included under `resources/licenses/`. Your explicitly launched editor and dev commands retain their own network behavior.

Dependencies retain their upstream licenses. The dashP source is MIT licensed; see `LICENSE`.
