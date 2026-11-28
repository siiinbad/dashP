import type { Project, Task } from "./types";
export function progress(project: Project, tasks: Task[]): number | null {
  if (project.progress_override !== null) return project.progress_override;
  const own = tasks.filter((t) => t.project_id === project.id);
  return own.length
    ? (own.filter((t) => t.done).length / own.length) * 100
    : null;
}
export function overall(projects: Project[], tasks: Task[]) {
  const values = projects
    .filter((p) => !p.is_missing)
    .map((p) => progress(p, tasks))
    .filter((n): n is number => n !== null);
  return {
    value: values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null,
    count: values.length,
  };
}
export function nextTask(project: Project, tasks: Task[]) {
  const own = tasks
    .filter((t) => t.project_id === project.id && !t.done)
    .sort((a, b) => a.sort_order - b.sort_order);
  return own.find((t) => t.id === project.pinned_task_id) ?? own[0];
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
