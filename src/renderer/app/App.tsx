import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Check,
  Folder,
  FolderOpen,
  Grid2X2,
  LayoutDashboard,
  LayoutList,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  X,
  MonitorUp,
} from "lucide-react";
import type { ServerState, Snapshot } from "../../shared/types";
import { progress } from "../../shared/progress";
import { AppContext } from "./context";
import { ProjectDetail } from "../screens/ProjectDetail";
import { SettingsView } from "../screens/Settings";
import { Dashboard } from "../dashboard/Dashboard";
import { Empty, Modal, ProgressBar, StatusChip } from "../components/UI";
import { DesktopWidgetPicker } from "../desktop/WidgetPicker";
import { version } from "../../../package.json";
import { useAppearance } from "./appearance";
import { Logo } from "../components/Logo";
import { LoadingScreen } from "../components/LoadingScreen";

export function App() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [servers, setServers] = useState<ServerState[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scan, setScan] = useState({
    running: false,
    warnings: [] as string[],
  });
  const [screen, setScreen] = useState<"dashboard" | "projects" | "settings">(
    "dashboard",
  );
  const [projectId, setProjectId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(false);
  const [newBoard, setNewBoard] = useState(false);
  const [desktopPicker, setDesktopPicker] = useState(false);
  const [boardName, setBoardName] = useState("");
  const [quickTask, setQuickTask] = useState(false);
  const [quickProject, setQuickProject] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    setData(await window.dashp.snapshot());
  }, []);
  const run = useCallback(
    async (fn: () => Promise<unknown>, success?: string) => {
      try {
        await fn();
        if (success) setNotice(success);
        setError("");
        return true;
      } catch (e) {
        setError(
          (e as Error).message.replace(
            /^Error invoking remote method '[^']+': Error: /,
            "",
          ),
        );
        return false;
      }
    },
    [],
  );
  useEffect(() => {
    void run(async () => {
      await refresh();
      setServers(await window.dashp.servers());
    });
    const off = window.dashp.onChanged(() => {
      void run(refresh);
    });
    const offScan = window.dashp.onScan(setScan);
    const offServers = window.dashp.onServers(setServers);
    const offNavigate = window.dashp.onNavigate((id) => {
      setDesktopPicker(false);
      setScreen("dashboard");
      setProjectId(id);
      setSearch("");
      setEditing(false);
    });
    return () => {
      off();
      offScan();
      offServers();
      offNavigate();
    };
  }, [refresh, run]);
  useAppearance(data?.settings);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "n" &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        setQuickTask(true);
      }
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        setProjectId(null);
        setSearch("");
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const chooseRoot = async () => {
    await run(async () => {
      const folder = await window.dashp.chooseFolder();
      if (folder) {
        await window.dashp.updateSettings({ projects_folder: folder });
        await window.dashp.rescan();
      }
    });
  };
  if (!data)
    return (
      <LoadingScreen
        error={error}
        retry={() => {
          setError("");
          void run(async () => {
            await refresh();
            setServers(await window.dashp.servers());
          });
        }}
      />
    );
  if (!data.settings.projects_folder)
    return (
      <main className="welcome">
        <Logo />
        <span className="eyebrow">LOCAL / PROJECT WORKSPACE</span>
        <h1>
          Your projects.
          <br />
          One command center.
        </h1>
        <p>
          Bring your software projects together.
          <br />
          Your tasks, your progress, all on your device.
        </p>
        <button className="primary" onClick={() => void chooseRoot()}>
          <FolderOpen size={18} />
          Choose your projects folder
        </button>
        <small>One folder. Any stack. Always offline.</small>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
      </main>
    );
  const folderName = data.settings.projects_folder
    .split(/[\\/]/)
    .filter(Boolean)
    .at(-1);
  const currentProject = data.projects.find((p) => p.id === projectId);
  const navigate = (value: typeof screen) => {
    setScreen(value);
    setProjectId(null);
    setSearch("");
    setEditing(false);
  };
  const sortProjects = [...data.projects].sort((a, b) =>
    data.settings.default_sort === "updated"
      ? b.updated_at.localeCompare(a.updated_at)
      : data.settings.default_sort === "progress"
        ? (progress(b, data.tasks) ?? -1) - (progress(a, data.tasks) ?? -1)
        : a.name.localeCompare(b.name),
  );
  const filtered = sortProjects.filter((p) =>
    `${p.name} ${p.stack} ${p.status}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <AppContext.Provider
      value={{
        data,
        servers,
        run,
        openProject: (id) => {
          setProjectId(id);
          setSearch("");
          setEditing(false);
        },
      }}
    >
      <div
        className={`app-shell ${!search && !currentProject && screen === "dashboard" ? "dashboard-page" : ""}`}
      >
        <aside className="sidebar">
          <button
            className="brand"
            onClick={() => navigate("dashboard")}
            aria-label="dashP home"
          >
            <Logo surface="sidebar" />
            <span>
              dash<span className="accent">P</span>
            </span>
          </button>
          <div className="workspace-label">LOCAL WORKSPACE</div>
          <nav aria-label="Workspace">
            <button
              className={
                screen === "dashboard" && !projectId
                  ? "nav-item active"
                  : "nav-item"
              }
              onClick={() => navigate("dashboard")}
            >
              <LayoutDashboard size={18} />
              Overview
            </button>
            <button
              className={
                screen === "projects" && !projectId
                  ? "nav-item active"
                  : "nav-item"
              }
              onClick={() => navigate("projects")}
            >
              <LayoutList size={18} />
              All projects
              <span className="nav-count">{data.projects.length}</span>
            </button>
          </nav>
          <div className="sidebar-section">
            <span className="workspace-label">YOUR BOARDS</span>
            <button
              className="icon-button"
              aria-label="Add dashboard"
              onClick={() => setNewBoard(true)}
            >
              <Plus size={15} />
            </button>
          </div>
          <nav aria-label="Dashboards">
            {data.dashboards.map((d) => (
              <button
                key={d.id}
                className={`board-link ${data.settings.active_dashboard_id === d.id && screen === "dashboard" && !projectId ? "selected" : ""}`}
                onClick={() => {
                  navigate("dashboard");
                  void run(() =>
                    window.dashp.updateSettings({ active_dashboard_id: d.id }),
                  );
                }}
              >
                <Grid2X2 size={15} />
                <span>{d.name}</span>
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="local-label">
              <span className="live-dot" />
              Stored on this device
            </div>
            <button
              className={screen === "settings" ? "nav-item active" : "nav-item"}
              onClick={() => navigate("settings")}
            >
              <Settings size={18} />
              Settings
            </button>
            <div className="sidebar-version">
              dashP <span>v{version}</span>
            </div>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="folder-label" title={data.settings.projects_folder}>
              <Folder size={17} />
              <span>{folderName}</span>
              <span className="topbar-slash">/</span>
              <span className="muted">workspace</span>
              <select
                className="compact-board-select"
                aria-label="Dashboard"
                value={
                  data.settings.active_dashboard_id ?? data.dashboards[0].id
                }
                onChange={(e) => {
                  navigate("dashboard");
                  void run(() =>
                    window.dashp.updateSettings({
                      active_dashboard_id: e.target.value,
                    }),
                  );
                }}
              >
                {data.dashboards.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
              <button
                className="icon-button compact-board-add"
                aria-label="Add dashboard"
                onClick={() => setNewBoard(true)}
              >
                <Plus size={15} />
              </button>
            </div>
            <div className="topbar-actions">
              <button
                className="quiet"
                aria-label="Desktop widgets"
                title="Manage floating desktop widgets"
                onClick={() => setDesktopPicker(true)}
              >
                <MonitorUp size={16} />
                <span>Desktop widgets</span>
              </button>
              <div className="search-field">
                <Search size={16} />
                <input
                  ref={searchRef}
                  aria-label="Search projects"
                  placeholder="Find a project…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <kbd>Ctrl K</kbd>
              </div>
              <button
                className="quiet"
                disabled={scan.running}
                onClick={() => void run(() => window.dashp.rescan())}
              >
                <RefreshCw size={15} className={scan.running ? "spin" : ""} />
                <span>{scan.running ? "Scanning" : "Rescan"}</span>
              </button>
            </div>
          </header>
          <main className="main-content">
            {error && (
              <div role="alert" className="banner error">
                <span>{error}</span>
                <button
                  className="icon-button"
                  aria-label="Dismiss error"
                  onClick={() => setError("")}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {scan.warnings.length > 0 && (
              <div className="banner warning" role="status">
                <span>{scan.warnings.join(" ")}</span>
                <button
                  className="icon-button"
                  aria-label="Dismiss scan warnings"
                  onClick={() => setScan({ ...scan, warnings: [] })}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {search || (screen === "projects" && !projectId) ? (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">PROJECT LIBRARY</div>
                    <h1>
                      {search ? "Search results" : "All projects"}
                      <span className="heading-count">{filtered.length}</span>
                    </h1>
                    <p>Every stack, one place. Progress stays in your hands.</p>
                  </div>
                  <button
                    onClick={() => setQuickTask(true)}
                    disabled={!data.projects.length}
                  >
                    <Plus size={16} />
                    Add task
                  </button>
                </div>
                {!filtered.length ? (
                  <Empty>
                    {search
                      ? "No projects match your search."
                      : "No projects found. Add a marker-bearing folder to your projects directory, then rescan."}
                  </Empty>
                ) : (
                  <div className="project-library">
                    {filtered.map((p) => (
                      <button
                        key={p.id}
                        className="library-card"
                        onClick={() => {
                          setProjectId(p.id);
                          setSearch("");
                        }}
                      >
                        <div className="row spread">
                          <span className="stack-badge">{p.stack}</span>
                          <StatusChip project={p} />
                        </div>
                        <h2>{p.name}</h2>
                        <p className="path-text">{p.folder_path}</p>
                        <ProgressBar value={progress(p, data.tasks)} />
                        <div className="row spread muted">
                          <span>
                            {progress(p, data.tasks) === null
                              ? "No tasks yet"
                              : `${Math.round(progress(p, data.tasks)!)}% complete`}
                          </span>
                          {p.is_missing && (
                            <span className="missing-label">
                              Folder missing
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : currentProject ? (
              <>
                <button
                  className="back-button"
                  onClick={() => setProjectId(null)}
                >
                  <ArrowLeft size={16} />
                  Back to workspace
                </button>
                <ProjectDetail
                  key={currentProject.id}
                  project={currentProject}
                />
              </>
            ) : screen === "settings" ? (
              <SettingsView chooseRoot={chooseRoot} />
            ) : (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">WORKSPACE / OVERVIEW</div>
                    <h1>
                      Your work, in view<span className="accent">.</span>
                    </h1>
                    <p>
                      {data.projects.filter((p) => !p.is_missing).length}{" "}
                      projects indexed. Your next move starts here.
                    </p>
                  </div>
                  <div className="row">
                    <button
                      onClick={() => setQuickTask(true)}
                      disabled={!data.projects.length}
                    >
                      <Plus size={16} />
                      Add task
                    </button>
                    <button
                      className={editing ? "primary" : ""}
                      onClick={() => setEditing(!editing)}
                    >
                      {editing ? <Check size={16} /> : <Pencil size={15} />}
                      <span>{editing ? "Done editing" : "Edit layout"}</span>
                    </button>
                  </div>
                </div>
                <Dashboard
                  key={
                    data.settings.active_dashboard_id ?? data.dashboards[0]?.id
                  }
                  editing={editing}
                />
              </>
            )}
          </main>
          <footer className="main-footer">
            <span>
              <Activity size={12} />
              Progress is yours to define.
            </span>
            <span>
              {scan.running ? (
                <>
                  <LoaderCircle size={12} className="spin" />
                  Refreshing folders
                </>
              ) : (
                <>
                  <span className="live-dot" />
                  Saved on this device
                </>
              )}
            </span>
          </footer>
        </div>
        {notice && (
          <div className="toast" role="status">
            <Check size={16} />
            {notice}
          </div>
        )}
        {desktopPicker && (
          <DesktopWidgetPicker close={() => setDesktopPicker(false)} />
        )}
        {newBoard && (
          <Modal title="A new board" close={() => setNewBoard(false)}>
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await window.dashp.addDashboard(boardName);
                  setBoardName("");
                  setNewBoard(false);
                  navigate("dashboard");
                });
              }}
            >
              <label>
                Board name
                <input
                  autoFocus
                  required
                  maxLength={100}
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                  placeholder="Side projects"
                />
              </label>
              <button className="primary" type="submit">
                Create board
              </button>
            </form>
          </Modal>
        )}
        {quickTask && (
          <Modal title="One small next step" close={() => setQuickTask(false)}>
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await window.dashp.addTask(
                    quickProject || data.projects[0].id,
                    quickTitle,
                  );
                  setQuickTitle("");
                  setQuickTask(false);
                }, "Task added");
              }}
            >
              <label>
                Project
                <select
                  value={quickProject || data.projects[0]?.id || ""}
                  onChange={(e) => setQuickProject(e.target.value)}
                >
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.is_missing ? " (missing)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Task
                <input
                  autoFocus
                  required
                  maxLength={500}
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="What’s the next step?"
                />
              </label>
              <button
                className="primary"
                type="submit"
                disabled={!data.projects.length || !quickTitle.trim()}
              >
                <Plus size={16} />
                Add task
              </button>
              <small className="muted">
                You can add notes, a priority, and a due date in project
                details.
              </small>
            </form>
          </Modal>
        )}
      </div>
    </AppContext.Provider>
  );
}
