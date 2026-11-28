import { useEffect, useRef, useState } from "react";
import {
  Download,
  FolderOpen,
  Moon,
  Save,
  ShieldCheck,
  Upload,
} from "lucide-react";
import type { ImportPreview } from "../../shared/types";
import { useApp } from "../app/context";
import { Modal } from "../components/UI";
import { ColorControls } from "./Colors";
import { useTileState } from "../tiles/state";
import { PlasmaWidgetControls } from "../desktop/PlasmaWidget";

export function SettingsView({
  chooseRoot,
}: {
  chooseRoot: () => Promise<void>;
}) {
  const { data, run } = useApp();
  const categories = [
    "General",
    "Appearance",
    "Desktop",
    "Data",
    "Privacy",
  ] as const;
  const [category, setCategory] =
    useState<(typeof categories)[number]>("General");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const { state: tiles } = useTileState();
  const [editor, setEditor] = useState(data.settings.editor_command);
  const [theme, setTheme] = useState(data.settings.theme);
  const [colors, setColors] = useState(data.settings.colors);
  const savedColors = JSON.stringify(data.settings.colors);
  useEffect(() => setColors(JSON.parse(savedColors)), [savedColors]);
  useEffect(() => setTheme(data.settings.theme), [data.settings.theme]);
  useEffect(
    () => setEditor(data.settings.editor_command),
    [data.settings.editor_command],
  );
  useEffect(
    () => setSort(data.settings.default_sort),
    [data.settings.default_sort],
  );
  const [sort, setSort] = useState(data.settings.default_sort);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [root, setRoot] = useState("");
  const [busy, setBusy] = useState(false);
  const previewImport = () =>
    void run(async () => {
      const result = await window.dashp.previewImport();
      if (result) {
        setPreview(result);
        setRoot(data.settings.projects_folder ?? "");
        setMode("merge");
      }
    });
  return (
    <>
      <div className="settings-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">WORKSPACE / PREFERENCES</div>
            <h1>
              Settings<span className="accent">.</span>
            </h1>
          </div>
        </div>
        <div
          className="settings-tabs"
          role="tablist"
          aria-label="Settings categories"
        >
          {categories.map((name, index) => (
            <button
              key={name}
              ref={(element) => {
                tabs.current[index] = element;
              }}
              id={`settings-tab-${name.toLowerCase()}`}
              role="tab"
              aria-selected={category === name}
              aria-controls={`settings-${name.toLowerCase()}`}
              tabIndex={category === name ? 0 : -1}
              onClick={() => setCategory(name)}
              onKeyDown={(event) => {
                const step =
                  event.key === "ArrowRight"
                    ? 1
                    : event.key === "ArrowLeft"
                      ? -1
                      : 0;
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? categories.length - 1
                      : step
                        ? (index + step + categories.length) % categories.length
                        : null;
                if (next === null) return;
                event.preventDefault();
                setCategory(categories[next]);
                tabs.current[next]?.focus();
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div
          className="settings-category"
          role="tabpanel"
          id={`settings-${category.toLowerCase()}`}
          aria-labelledby={`settings-tab-${category.toLowerCase()}`}
        >
          {category === "General" && (
            <div className="settings-columns">
              <form
                className="panel form-stack settings-panel"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(
                    () =>
                      window.dashp.updateSettings({
                        editor_command: editor,
                        default_sort: sort,
                      }),
                    "Preferences saved",
                  );
                }}
              >
                <h2>Your preferences</h2>
                <label>
                  Editor command
                  <input
                    aria-label="Editor command"
                    required
                    maxLength={4096}
                    placeholder="code"
                    value={editor}
                    onChange={(event) => setEditor(event.target.value)}
                  />
                  <small>Quote executable paths that contain spaces.</small>
                </label>
                <label>
                  Default project sort
                  <select
                    aria-label="Default project sort"
                    value={sort}
                    onChange={(event) =>
                      setSort(event.target.value as typeof sort)
                    }
                  >
                    <option value="name">Name</option>
                    <option value="updated">Recently updated</option>
                    <option value="progress">Progress</option>
                  </select>
                </label>
                <button className="primary" type="submit">
                  <Save size={15} />
                  Save preferences
                </button>
              </form>
              <section className="panel settings-panel">
                <h2>Your projects folder</h2>
                <p className="muted">
                  dashP looks one level inside this folder. Previous projects
                  are kept if you change it.
                </p>
                <div
                  className="folder-box"
                  title={data.settings.projects_folder ?? ""}
                >
                  {data.settings.projects_folder}
                </div>
                <button onClick={() => void chooseRoot()}>
                  <FolderOpen size={15} />
                  Change folder
                </button>
              </section>
            </div>
          )}
          {category === "Appearance" && (
            <form
              className="panel settings-panel appearance-form"
              onSubmit={(event) => {
                event.preventDefault();
                void run(
                  () => window.dashp.updateSettings({ theme, colors }),
                  "Preferences saved",
                );
              }}
            >
              <div className="settings-section-heading">
                <h2>
                  <Moon size={17} />
                  Appearance
                </h2>
                <label className="theme-select">
                  Theme
                  <select
                    aria-label="Theme"
                    value={theme}
                    onChange={(event) =>
                      setTheme(event.target.value as typeof theme)
                    }
                  >
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                  </select>
                </label>
                <button className="primary" type="submit">
                  <Save size={15} />
                  Save preferences
                </button>
              </div>
              <ColorControls
                theme={theme}
                colors={colors[theme]}
                change={(value) => setColors({ ...colors, [theme]: value })}
              />
            </form>
          )}
          {category === "Desktop" &&
            (window.dashp.platform === "linux" ? (
              <section className="panel settings-panel">
                <h2>Desktop widget</h2>
                <PlasmaWidgetControls />
              </section>
            ) : (
              <section className="panel settings-panel form-stack">
                <h2>Desktop tiles</h2>
                <p className="muted">
                  Keep progress on your desktop, behind your windows.
                </p>
                <div className="row wrap">
                  <button
                    onClick={() => void run(() => window.tiles.openPicker())}
                  >
                    Add tile
                  </button>
                  <button
                    disabled={!tiles?.tiles.length}
                    onClick={() =>
                      void run(() => window.tiles.edit(!tiles?.editing))
                    }
                  >
                    {tiles?.editing
                      ? "Finish editing tiles"
                      : "Edit tile layout"}
                  </button>
                </div>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    aria-label="Start tiles on login"
                    checked={tiles?.startOnLogin ?? false}
                    disabled={!tiles}
                    onChange={(event) =>
                      void run(() =>
                        window.tiles.autostart(event.target.checked),
                      )
                    }
                  />
                  Start tiles on login
                </label>
                <small>
                  Off by default. Restore saved tiles at login without opening
                  the dashboard. Quit from the tray to stop dashP.
                </small>
                {tiles?.notices.map((notice) => (
                  <p className="banner warning" key={notice}>
                    {notice}
                  </p>
                ))}
              </section>
            ))}
          {category === "Data" && (
            <section className="panel settings-panel">
              <h2>Take your workspace with you</h2>
              <p className="muted">
                Export projects, tasks, boards, desktop widgets, notes, and
                preferences as one JSON file.
              </p>
              <div className="row wrap">
                <button
                  onClick={() => void run(() => window.dashp.exportData())}
                >
                  <Download size={15} />
                  Export data
                </button>
                <button onClick={previewImport}>
                  <Upload size={15} />
                  Import data
                </button>
              </div>
              <div className="info-note">
                <ShieldCheck size={17} />
                <p>
                  A database backup is saved automatically before every import
                  and schema migration.
                </p>
              </div>
            </section>
          )}
          {category === "Privacy" && (
            <section className="panel settings-panel privacy-panel">
              <h2>Local by design.</h2>
              <p>
                Everything stays on this device. No accounts, analytics, cloud
                sync, or update checks.
              </p>
              <p>
                Your editor and dev commands run only when you start them. Those
                programs follow their own network settings.
              </p>
              <div className="shortcut-list">
                <span>Find a project</span>
                <kbd>Ctrl K</kbd>
                <span>Quick add task</span>
                <kbd>Ctrl N</kbd>
                <span>Back / close dialog</span>
                <kbd>Esc</kbd>
              </div>
            </section>
          )}
        </div>
      </div>
      {preview && (
        <Modal
          title="Bring in your workspace"
          close={() => {
            if (!busy) setPreview(null);
          }}
        >
          <div className="form-stack">
            <p className="muted">
              {preview.projects} projects · {preview.tasks} tasks ·{" "}
              {preview.conflicts} matching projects before folder mapping.
              Matching records use the newer timestamp; ties keep local data.
            </p>
            <label>
              Import mode
              <select
                aria-label="Import mode"
                value={mode}
                disabled={busy}
                onChange={(e) => setMode(e.target.value as typeof mode)}
              >
                <option value="merge">Merge with existing data</option>
                <option value="replace">Replace existing data</option>
              </select>
            </label>
            {mode === "replace" && (
              <div className="banner warning">
                Replace removes your current projects, tasks, and boards after
                saving a backup.
              </div>
            )}
            <label>
              Projects folder on this device
              <div className="row">
                <input
                  aria-label="Import projects folder"
                  readOnly
                  value={root}
                />
                <button
                  aria-label="Map imported projects to folder"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await window.dashp.chooseFolder();
                      if (result) setRoot(result);
                    })
                  }
                >
                  <FolderOpen size={16} />
                </button>
              </div>
              <small>
                Projects are matched to immediate subfolders by their relative
                folder names. Source: {preview.sourceFolder ?? "No folder set"}
              </small>
            </label>
            <div className="modal-actions">
              <button disabled={busy} onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void run(async () => {
                    await window.dashp.importData(
                      preview.token,
                      mode,
                      root || undefined,
                    );
                    setPreview(null);
                  }, "Workspace imported").finally(() => setBusy(false));
                }}
              >
                {busy
                  ? "Importing…"
                  : mode === "replace"
                    ? "Back up & replace"
                    : "Back up & merge"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
