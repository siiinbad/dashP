import type { TileProjects } from "../../shared/tiles";
export function NextSteps({
  projects,
  height,
}: {
  projects: TileProjects["projects"];
  height: number;
}) {
  const count = Math.max(1, Math.floor((height - 58) / 70));
  const next = projects.filter(
    (project) =>
      !project.missing && project.status === "Active" && project.nextStep,
  );
  return (
    <div className="tile-next">
      <h1 className="tile-label">
        NEXT STEPS <span>{Math.min(count, next.length)}</span>
      </h1>
      <div className="tile-scroll" tabIndex={0} aria-label="Next steps">
        {next.length ? (
          next.slice(0, count).map((project, i) => (
            <article className="tile-step" key={project.id}>
              <span className="tile-step-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <small>{project.name}</small>
                <p>{project.nextStep}</p>
              </div>
            </article>
          ))
        ) : (
          <p className="tile-empty">
            Next tasks from Active projects appear here.
          </p>
        )}
      </div>
    </div>
  );
}
