import type { Snapshot } from "./types";
import type { TileProjects } from "./tiles";
import { overall, progress, nextTask } from "./progress";
export function desktopProjects(
  data: Pick<Snapshot, "projects" | "tasks">,
): TileProjects {
  return {
    overall: overall(data.projects, data.tasks).value,
    projects: data.projects.map((project) => ({
      id: project.id,
      name: project.name,
      status: project.status,
      progress: progress(project, data.tasks),
      nextStep: nextTask(project, data.tasks)?.title ?? null,
      missing: project.is_missing,
    })),
  };
}
