import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCheck,
  Code2,
  CornerDownRight,
  FolderX,
  Play,
  Plus,
  Square,
} from "lucide-react";
import type { Project, Widget } from "../../shared/types";
import { localDate, nextTask, overall, progress } from "../../shared/progress";
import { useApp } from "../app/context";
import { Empty, ProgressBar, relativeTime, StatusChip } from "../components/UI";
type WidgetView = Pick<Widget, "id" | "widget_type" | "config">;

export const widgetInfo = {
  overall: [
    "Overall progress",
    "The big picture, from your tasks and overrides.",
  ],
  status: ["Status breakdown", "Where your projects stand."],
  project: [
    "Project card",
    "Progress, a next step, and your project shortcuts.",
  ],
  next: ["Next up", "The next unfinished task in each active project."],
  due: ["Due soon", "Upcoming deadlines, with overdue tasks first."],
  blocked: ["Blocked", "Projects that could use a little attention."],
  "quick-add": ["Quick add", "Capture a task without leaving your board."],
  recent: ["Recently updated", "Pick up where you left off."],
  launcher: ["Launcher", "Open your editor or run a dev server."],
  notes: ["Notes", "A little room to think."],
} as const;
export function LaunchButtons({
  project,
  compact = false,
}: {
  project: Project;
  compact?: boolean;
}) {
  const { run, servers } = useApp();
  const running = servers.find((s) => s.projectId === project.id)?.running;
  return (
    <div className="launch-buttons">
      <button
        className={compact ? "icon-button" : "quiet"}
        title="Open in editor"
        aria-label={`Open ${project.name} in editor`}
        disabled={project.is_missing}
        onClick={() => void run(() => window.dashp.openEditor(project.id))}
      >
        <Code2 size={15} />
        {!compact && "Open editor"}
      </button>
      <button
        className={compact ? "icon-button" : "quiet"}
        title={
          running
            ? "Stop server"
            : project.dev_server_command
              ? "Start dev server"
              : "Set a command in project details"
        }
        aria-label={`${running ? "Stop" : "Start"} ${project.name} server`}
        disabled={
          !running && (project.is_missing || !project.dev_server_command.trim())
        }
        onClick={() =>
          void run(() =>
            running
              ? window.dashp.stopServer(project.id)
              : window.dashp.startServer(project.id),
          )
        }
      >
        {running ? <Square size={13} /> : <Play size={14} />}{" "}
        {!compact && (running ? "Stop server" : "Start server")}
      </button>
    </div>
  );
}
function ProjectWidget({ widget }: { widget: WidgetView }) {
  const { data, openProject, run } = useApp();
  const [title, setTitle] = useState("");
  const p = data.projects.find((p) => p.id === widget.config.projectId);
  if (!p) return <Empty>Choose a project in this widget’s settings.</Empty>;
  const value = progress(p, data.tasks);
  const own = data.tasks.filter((t) => t.project_id === p.id);
  const next = nextTask(p, data.tasks);
  return (
    <div className="project-widget">
      <div className="row spread">
        <span className="stack-badge">{p.stack}</span>
        <StatusChip project={p} />
      </div>
      <button className="project-title" onClick={() => openProject(p.id)}>
        {p.name}
        <ArrowRight size={17} />
      </button>
      <div className="row spread progress-label">
        <span>
          {value === null
            ? "No tasks yet"
            : p.progress_override !== null
              ? "Manual progress"
              : `${own.filter((t) => t.done).length} of ${own.length} tasks complete`}
        </span>
        <strong>{value === null ? "—" : `${Math.round(value)}%`}</strong>
      </div>
      <ProgressBar value={value} />
      {p.is_missing ? (
        <div className="missing-note">
          <FolderX size={14} />
          Folder missing · your data is safe
        </div>
      ) : (
        <div className="next-step">
          <span className="micro-label">NEXT STEP</span>
          <button onClick={() => openProject(p.id)}>
            <CornerDownRight size={15} />
            <span>{next?.title ?? "Set your next small step"}</span>
          </button>
        </div>
      )}
      <form
        className="inline-add"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await window.dashp.addTask(p.id, title);
            setTitle("");
          });
        }}
      >
        <Plus size={14} />
        <input
          aria-label={`Quick task for ${p.name}`}
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task…"
        />
        <button
          className="icon-button"
          type="submit"
          disabled={!title.trim()}
          aria-label={`Add task to ${p.name}`}
        >
          <ArrowRight size={15} />
        </button>
      </form>
      <div className="project-widget-bottom">
        <LaunchButtons project={p} />
        <span
          title={new Date(p.updated_at).toLocaleString()}
          className="updated-time"
        >
          {relativeTime(p.updated_at)}
        </span>
      </div>
    </div>
  );
}
function OverallWidget() {
  const { data } = useApp();
  const stats = overall(data.projects, data.tasks);
  const done = data.tasks.filter(
    (t) =>
      t.done &&
      data.projects.some((p) => p.id === t.project_id && !p.is_missing),
  ).length;
  const total = data.tasks.filter((t) =>
    data.projects.some((p) => p.id === t.project_id && !p.is_missing),
  ).length;
  return (
    <div className="overall-widget">
      <div
        className="progress-ring"
        style={{
          background: `conic-gradient(var(--accent) ${(stats.value ?? 0) * 3.6}deg, var(--track) 0deg)`,
        }}
        role="img"
        aria-label={
          stats.value === null
            ? "No progress to measure yet"
            : `${Math.round(stats.value)} percent overall`
        }
      >
        <div>
          <strong>
            {stats.value === null ? "—" : Math.round(stats.value)}
            {stats.value !== null && <span>%</span>}
          </strong>
          <small>
            {stats.value === null ? "No tasks yet" : "overall complete"}
          </small>
        </div>
      </div>
      <div className="overall-copy">
        <span>
          <CheckCheck size={15} />
          <strong>{done}</strong> / {total} tasks done
        </span>
        <p>
          {stats.count
            ? `Average of ${stats.count} project${stats.count === 1 ? "" : "s"} with progress`
            : "Add your first task to get started"}
        </p>
      </div>
    </div>
  );
}
function StatusWidget() {
  const { data } = useApp();
  const present = data.projects.filter((p) => !p.is_missing);
  const labels = ["Planning", "Active", "Blocked", "Done"] as const;
  return (
    <div className="status-widget">
      <div className="status-summary">
        <strong>{present.length}</strong>
        <span>projects in your workspace</span>
      </div>
      <div className="status-meter">
        {labels.map((s) => (
          <span
            key={s}
            className={`meter-${s.toLowerCase()}`}
            style={{
              flex: present.filter((p) => p.status === s).length || 0.001,
            }}
          />
        ))}
      </div>
      <div className="status-grid">
        {labels.map((s) => (
          <div key={s}>
            <span className={`status-dot meter-${s.toLowerCase()}`} />
            <span>{s}</span>
            <strong>{present.filter((p) => p.status === s).length}</strong>
          </div>
        ))}
      </div>
      {data.projects.some((p) => p.is_missing) && (
        <small className="muted">
          {data.projects.filter((p) => p.is_missing).length} missing folders
          kept in your library
        </small>
      )}
    </div>
  );
}
function NextWidget({ count }: { count: number }) {
  const { data, openProject, run } = useApp();
  const items = data.projects
    .filter((p) => p.status === "Active" && !p.is_missing)
    .map((p) => ({ p, task: nextTask(p, data.tasks) }))
    .filter((item) => item.task)
    .slice(0, count);
  return items.length ? (
    <div className="task-feed">
      {items.map(({ p, task }) => (
        <div key={p.id} className="feed-row">
          <button
            className="task-check"
            aria-label={`Complete ${task!.title}`}
            onClick={() =>
              void run(() => window.dashp.updateTask(task!.id, { done: true }))
            }
          />
          <button className="feed-link" onClick={() => openProject(p.id)}>
            <span>{task!.title}</span>
            <small>{p.name}</small>
          </button>
          <ArrowRight size={14} className="muted" />
        </div>
      ))}
    </div>
  ) : (
    <Empty>
      Next steps from Active projects will land here. Pin a task in project
      details.
    </Empty>
  );
}
function DueWidget({ count }: { count: number }) {
  const { data, openProject, run } = useApp();
  const today = localDate();
  const items = data.tasks
    .filter(
      (t) =>
        !t.done &&
        t.due_date &&
        data.projects.some((p) => p.id === t.project_id && !p.is_missing),
    )
    .sort(
      (a, b) =>
        a.due_date!.localeCompare(b.due_date!) || a.sort_order - b.sort_order,
    )
    .slice(0, count);
  return items.length ? (
    <div className="task-feed">
      {items.map((t) => (
        <div key={t.id} className="feed-row">
          <button
            className="task-check"
            aria-label={`Complete ${t.title}`}
            onClick={() =>
              void run(() => window.dashp.updateTask(t.id, { done: true }))
            }
          />
          <button
            className="feed-link"
            onClick={() => openProject(t.project_id)}
          >
            <span>{t.title}</span>
            <small>
              {data.projects.find((p) => p.id === t.project_id)?.name}
            </small>
          </button>
          <span
            className={t.due_date! < today ? "due-badge overdue" : "due-badge"}
          >
            {t.due_date! < today ? "Overdue · " : ""}
            {new Date(`${t.due_date}T00:00:00`).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
          </span>
        </div>
      ))}
    </div>
  ) : (
    <Empty>
      No deadlines on the horizon. Tasks with due dates appear here.
    </Empty>
  );
}
function QuickAdd() {
  const { data, run } = useApp();
  const [id, setId] = useState(data.projects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  return (
    <form
      className="form-stack quick-widget"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await window.dashp.addTask(id, title);
          setTitle("");
        });
      }}
    >
      <label>
        Project
        <select required value={id} onChange={(e) => setId(e.target.value)}>
          <option value="" disabled>
            Choose a project
          </option>
          {data.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Next task
        <input
          required
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="One thing to move forward…"
        />
      </label>
      <button className="primary" type="submit" disabled={!id || !title.trim()}>
        <Plus size={15} />
        Add task
      </button>
    </form>
  );
}
function Notes({
  widget,
  save,
}: {
  widget: WidgetView;
  save: (widget: WidgetView) => void;
}) {
  const [text, setText] = useState(widget.config.text ?? "");
  useEffect(() => setText(widget.config.text ?? ""), [widget.config.text]);
  return (
    <textarea
      className="scratchpad"
      aria-label="Scratch pad notes"
      placeholder="Ideas, reminders, the thing you don’t want to forget…"
      maxLength={100000}
      value={text}
      onChange={(e) => {
        const value = e.target.value;
        setText(value);
        save({ ...widget, config: { ...widget.config, text: value } });
      }}
    />
  );
}
export function WidgetContent({
  widget,
  save,
}: {
  widget: WidgetView;
  save: (widget: WidgetView) => void;
}) {
  const { data, openProject } = useApp();
  const count = widget.config.count ?? 6;
  switch (widget.widget_type) {
    case "project":
      return <ProjectWidget widget={widget} />;
    case "overall":
      return <OverallWidget />;
    case "status":
      return <StatusWidget />;
    case "next":
      return <NextWidget count={count} />;
    case "due":
      return <DueWidget count={count} />;
    case "quick-add":
      return <QuickAdd />;
    case "notes":
      return <Notes widget={widget} save={save} />;
    case "blocked": {
      const projects = data.projects
        .filter((p) => p.status === "Blocked" && !p.is_missing)
        .slice(0, count);
      return projects.length ? (
        <div className="task-feed">
          {projects.map((p) => (
            <button
              className="blocked-row"
              key={p.id}
              onClick={() => openProject(p.id)}
            >
              <span className="row spread">
                <strong>{p.name}</strong>
                <span className="status-dot meter-blocked" />
              </span>
              <span>{p.notes || "No blocker notes yet."}</span>
            </button>
          ))}
        </div>
      ) : (
        <Empty>A clear path ahead. No projects are blocked.</Empty>
      );
    }
    case "recent":
      return (
        <div className="task-feed">
          {[...data.projects]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .slice(0, count)
            .map((p) => (
              <button
                key={p.id}
                className="recent-row"
                onClick={() => openProject(p.id)}
              >
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.stack}
                    {p.is_missing ? " · Missing" : ""}
                  </small>
                </div>
                <span className="muted">{relativeTime(p.updated_at)}</span>
              </button>
            ))}
          {!data.projects.length && (
            <Empty>Your projects will appear here after a scan.</Empty>
          )}
        </div>
      );
    case "launcher":
      return (
        <div className="task-feed">
          {data.projects
            .filter((p) => !p.is_missing)
            .slice(0, count)
            .map((p) => (
              <div key={p.id} className="launcher-row">
                <button
                  className="text-button"
                  onClick={() => openProject(p.id)}
                >
                  {p.name}
                </button>
                <LaunchButtons project={p} compact />
              </div>
            ))}
          {!data.projects.length && (
            <Empty>Discover a project to get started.</Empty>
          )}
        </div>
      );
  }
}
