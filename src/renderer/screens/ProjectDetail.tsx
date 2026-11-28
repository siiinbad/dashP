import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Pin,
  Plus,
  Save,
  Terminal,
  Trash2,
} from "lucide-react";
import type { Project, Task } from "../../shared/types";
import { statuses } from "../../shared/types";
import { localDate, progress } from "../../shared/progress";
import { useApp } from "../app/context";
import {
  Empty,
  Modal,
  ProgressBar,
  StatusChip,
  TaskToggle,
} from "../components/UI";
import { LaunchButtons } from "../dashboard/widgets";

export function ProjectDetail({ project }: { project: Project }) {
  const { data, run, servers } = useApp();
  const tasks = data.tasks
    .filter((t) => t.project_id === project.id)
    .sort((a, b) => a.sort_order - b.sort_order);
  const [title, setTitle] = useState("");
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [deleteTask, setDeleteTask] = useState<Task | null>(null);
  const [dragging, setDragging] = useState("");
  const [draft, setDraft] = useState({
    name: project.name,
    status: project.status,
    notes: project.notes,
    pinned_task_id: project.pinned_task_id,
    progress_override: project.progress_override,
    dev_server_command: project.dev_server_command,
  });
  const value = progress(project, data.tasks);
  const server = servers.find((s) => s.projectId === project.id);
  const reorder = (id: string, target: number) => {
    const ids = tasks.map((t) => t.id);
    const from = ids.indexOf(id);
    if (from < 0 || target < 0 || target >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(target, 0, id);
    void run(() => window.dashp.reorderTasks(project.id, ids));
  };
  return (
    <>
      <div className="page-heading project-heading">
        <div>
          <div className="row">
            <span className="stack-badge">{project.stack}</span>
            <StatusChip project={project} />
            {project.is_missing && (
              <span className="missing-label">Folder missing</span>
            )}
          </div>
          <h1>{project.name}</h1>
          <p className="path-text" title={project.folder_path}>
            {project.folder_path}
          </p>
        </div>
        <LaunchButtons project={project} />
      </div>
      {project.is_missing && (
        <div className="banner warning">
          This folder was not found in your last scan. Your tasks and notes are
          kept. Restore the folder or map it during import, then rescan.
        </div>
      )}
      <div className="detail-columns">
        <section className="detail-main">
          <div className="panel">
            <div className="row spread">
              <h2>One task at a time</h2>
              <span className="muted">
                {tasks.filter((t) => t.done).length} / {tasks.length} complete
              </span>
            </div>
            <div className="detail-progress">
              <ProgressBar value={value} />
              <strong>
                {value === null ? "No tasks yet" : `${Math.round(value)}%`}
              </strong>
            </div>
            <form
              className="task-add-form"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await window.dashp.addTask(project.id, title);
                  setTitle("");
                });
              }}
            >
              <Plus size={17} />
              <input
                aria-label="New task title"
                maxLength={500}
                required
                placeholder="What’s the next step?"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <button
                type="submit"
                className="primary"
                disabled={!title.trim()}
              >
                Add task
              </button>
            </form>
            <div className="task-list" aria-label="Project tasks">
              {tasks.map((task, index) => (
                <div
                  key={task.id}
                  className={`task-row ${task.done ? "completed" : ""} ${dragging === task.id ? "dragging" : ""}`}
                  draggable
                  onDragStart={(e) => {
                    setDragging(task.id);
                    e.dataTransfer.setData("text/plain", task.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDragging("")}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragging) reorder(dragging, index);
                    setDragging("");
                  }}
                >
                  <span className="task-grip" title="Drag to reorder">
                    <GripVertical size={15} />
                  </span>
                  <TaskToggle task={task} />
                  <button
                    className="task-copy"
                    onClick={() => setEditTask({ ...task })}
                  >
                    <span>
                      {task.title}
                      {project.pinned_task_id === task.id && (
                        <Pin size={12} className="accent" />
                      )}
                    </span>
                    {task.notes && <small>{task.notes}</small>}
                    <span className="task-meta">
                      {task.priority && (
                        <span className={`priority-${task.priority}`}>
                          {task.priority === "med"
                            ? "Medium"
                            : task.priority === "high"
                              ? "High"
                              : "Low"}{" "}
                          priority
                        </span>
                      )}
                      {task.due_date && (
                        <span
                          className={
                            !task.done && task.due_date < localDate()
                              ? "overdue"
                              : ""
                          }
                        >
                          {!task.done && task.due_date < localDate()
                            ? "Overdue · "
                            : ""}
                          {new Date(
                            `${task.due_date}T00:00:00`,
                          ).toLocaleDateString()}
                        </span>
                      )}
                    </span>
                  </button>
                  <div className="task-row-actions">
                    <button
                      className="icon-button"
                      disabled={index === 0}
                      aria-label={`Move ${task.title} up`}
                      onClick={() => reorder(task.id, index - 1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      className="icon-button"
                      disabled={index === tasks.length - 1}
                      aria-label={`Move ${task.title} down`}
                      onClick={() => reorder(task.id, index + 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      className="icon-button danger"
                      aria-label={`Delete ${task.title}`}
                      onClick={() => setDeleteTask(task)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {!tasks.length && (
              <Empty>No tasks yet. Start with something small.</Empty>
            )}
            <small className="muted task-hint">
              Click a task to edit. Drag to reorder, or use the arrow buttons.
            </small>
          </div>
          <section className="panel server-panel">
            <div className="row spread">
              <h2>
                <Terminal size={16} />
                Dev server
              </h2>
              <span
                className={`server-indicator ${server?.running ? "accent" : "muted"}`}
              >
                <span className={server?.running ? "live-dot" : "idle-dot"} />
                {server?.running ? "Running" : "Stopped"}
              </span>
            </div>
            <pre
              className="server-log"
              tabIndex={0}
              aria-label="Dev server log"
            >
              {server?.log ||
                "Server output will appear here. Set a command in project settings, then press Start server."}
            </pre>
          </section>
        </section>
        <aside>
          <form
            className="panel form-stack project-settings"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                () => window.dashp.updateProject(project.id, draft),
                "Project saved",
              );
            }}
          >
            <h2>Project settings</h2>
            <label>
              Name
              <input
                required
                maxLength={500}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Status
              <select
                aria-label="Status"
                value={draft.status}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    status: e.target.value as Project["status"],
                  })
                }
              >
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Project notes
              <textarea
                rows={5}
                maxLength={100000}
                placeholder="Context, ideas, or what’s blocking you…"
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              />
            </label>
            <label>
              Pinned next step
              <select
                aria-label="Pinned next step"
                value={draft.pinned_task_id ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, pinned_task_id: e.target.value || null })
                }
              >
                <option value="">First unfinished task</option>
                {tasks
                  .filter((t) => !t.done)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Manual progress override
              <div className="suffix-input">
                <input
                  aria-label="Manual progress override"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  placeholder="Use task progress"
                  value={draft.progress_override ?? ""}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      progress_override:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
                <span>%</span>
              </div>
              <small>
                Leave blank to calculate from tasks. Status stays manual.
              </small>
            </label>
            <label>
              Dev server command
              <input
                aria-label="Dev server command"
                maxLength={4096}
                placeholder="npm run dev"
                value={draft.dev_server_command}
                onChange={(e) =>
                  setDraft({ ...draft, dev_server_command: e.target.value })
                }
              />
              <small>
                Runs in this project folder. Linux uses bash; Windows uses cmd.
                For PowerShell, enter powershell -NoProfile -Command "your
                command".
              </small>
            </label>
            <button className="primary" type="submit">
              <Save size={15} />
              Save changes
            </button>
          </form>
        </aside>
      </div>
      {editTask && (
        <Modal title="Edit task" close={() => setEditTask(null)}>
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await window.dashp.updateTask(editTask.id, {
                  title: editTask.title,
                  notes: editTask.notes,
                  done: editTask.done,
                  priority: editTask.priority,
                  due_date: editTask.due_date,
                });
                setEditTask(null);
              });
            }}
          >
            <label>
              Title
              <input
                autoFocus
                required
                maxLength={500}
                value={editTask.title}
                onChange={(e) =>
                  setEditTask({ ...editTask, title: e.target.value })
                }
              />
            </label>
            <label>
              Notes
              <textarea
                rows={4}
                maxLength={100000}
                value={editTask.notes}
                onChange={(e) =>
                  setEditTask({ ...editTask, notes: e.target.value })
                }
              />
            </label>
            <div className="form-grid">
              <label>
                Priority
                <select
                  aria-label="Priority"
                  value={editTask.priority ?? ""}
                  onChange={(e) =>
                    setEditTask({
                      ...editTask,
                      priority: (e.target.value as Task["priority"]) || null,
                    })
                  }
                >
                  <option value="">None</option>
                  <option value="low">Low</option>
                  <option value="med">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
              <label>
                Due date
                <input
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  value={editTask.due_date ?? ""}
                  onChange={(e) =>
                    setEditTask({
                      ...editTask,
                      due_date: e.target.value || null,
                    })
                  }
                />
              </label>
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={editTask.done}
                onChange={(e) =>
                  setEditTask({ ...editTask, done: e.target.checked })
                }
              />
              Completed
            </label>
            <button className="primary" type="submit">
              <Check size={15} />
              Save task
            </button>
          </form>
        </Modal>
      )}
      {deleteTask && (
        <Modal title="Delete this task?" close={() => setDeleteTask(null)}>
          <p>“{deleteTask.title}” will be permanently removed.</p>
          <div className="modal-actions">
            <button onClick={() => setDeleteTask(null)}>Cancel</button>
            <button
              className="danger-button"
              onClick={() =>
                void run(async () => {
                  await window.dashp.deleteTask(deleteTask.id);
                  if (draft.pinned_task_id === deleteTask.id)
                    setDraft({ ...draft, pinned_task_id: null });
                  setDeleteTask(null);
                })
              }
            >
              Delete task
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
