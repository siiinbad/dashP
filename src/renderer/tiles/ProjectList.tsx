import type { TileProjects } from "../../shared/tiles";
export function ProjectList({
  projects,
}: {
  projects: TileProjects["projects"];
}) {
  return (
    <div className="tile-projects">
      <h1 className="tile-label">
        PROJECTS <span>{projects.length}</span>
      </h1>
      <div className="tile-scroll" tabIndex={0} aria-label="Projects">
        {projects.length ? (
          projects.map((project) => (
            <article className="tile-project" key={project.id}>
              <div className="tile-project-title">
                <strong>{project.name}</strong>
                <small>{project.missing ? "Missing" : project.status}</small>
              </div>
              <div className="tile-project-progress">
                <div className="tile-bar">
                  <span style={{ width: `${project.progress ?? 0}%` }} />
                </div>
                <small>
                  {project.progress === null
                    ? "No tasks yet"
                    : `${Math.round(project.progress)}%`}
                </small>
              </div>
              <p className="tile-next-line">
                {project.nextStep ?? "No next step"}
              </p>
            </article>
          ))
        ) : (
          <p className="tile-empty">
            Choose your projects folder in the dashboard to get started.
          </p>
        )}
      </div>
    </div>
  );
}
