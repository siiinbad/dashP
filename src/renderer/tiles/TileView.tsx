import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { palette } from "../../shared/appearance";
import { GripVertical, Settings2, X } from "lucide-react";
import type { TileEdge } from "../../shared/tiles";
import { Clock } from "./Clock";
import { Overall } from "./Overall";
import { ProjectList } from "./ProjectList";
import { NextSteps } from "./NextSteps";
import { useTileProjects, useTileState } from "./state";
const edges: TileEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
export function TileView({ id }: { id: string }) {
  const { state, error, setError } = useTileState();
  const { data, error: projectError } = useTileProjects();
  const root = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const frame = useRef(0);
  const [height, setHeight] = useState(150);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setHeight(entry.contentRect.height),
    );
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const tile = state?.tiles.find((tile) => tile.id === id);
  const run = (job: Promise<unknown>) => {
    void job.catch((e) => setError(e.message));
  };
  const start = (event: PointerEvent, edge: TileEdge) => {
    if (!state?.editing || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = true;
    run(window.tiles.gesture(id, "start", edge));
  };
  const preview = () => {
    if (active.current && !frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        run(window.tiles.gesture(id, "preview"));
      });
  };
  const finish = (cancel = false) => {
    if (!active.current) return;
    active.current = false;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    run(window.tiles.gesture(id, cancel ? "cancel" : "commit"));
  };
  return (
    <div
      ref={root}
      className={`desktop-tile ${state?.editing ? "tile-editing" : ""} ${tile?.opaque ? "tile-opaque" : ""}`}
      style={
        palette(state?.theme ?? "dark", {
          ...state?.colors,
          ...tile?.colors,
        }) as CSSProperties
      }
      tabIndex={state?.editing ? 0 : -1}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          finish(true);
          return;
        }
        const delta: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        if (state?.editing && delta[event.key]) {
          event.preventDefault();
          run(window.tiles.nudge(id, ...delta[event.key], event.shiftKey));
        }
      }}
    >
      <div className="tile-content">
        {tile?.type === "clock" ? (
          <Clock />
        ) : tile?.type === "overall" ? (
          <Overall value={data.overall} />
        ) : tile?.type === "projects" ? (
          <ProjectList projects={data.projects} />
        ) : tile?.type === "next" ? (
          <NextSteps projects={data.projects} height={height} />
        ) : null}
      </div>
      {(error || projectError) && (
        <div className="tile-error" role="alert" title={error || projectError}>
          {error || projectError}
        </div>
      )}
      {state?.editing && (
        <>
          <div
            className="tile-drag"
            role="button"
            aria-label="Move tile"
            title="Drag to move. Arrow keys move; Shift + arrows resize."
            onPointerDown={(event) => start(event, "move")}
            onPointerMove={preview}
            onPointerUp={() => finish()}
            onPointerCancel={() => finish(true)}
            onLostPointerCapture={() => finish(true)}
          >
            <span>
              <GripVertical size={18} />
            </span>
            <button
              aria-label="Tile settings"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => run(window.tiles.openPicker(id))}
            >
              <Settings2 size={12} />
            </button>
            <button
              aria-label="Remove tile"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => run(window.tiles.remove(id))}
            >
              <X size={12} />
            </button>
          </div>
          {edges.map((edge) => (
            <div
              key={edge}
              className={`tile-handle tile-handle-${edge}`}
              role="button"
              aria-label={`Resize ${edge}`}
              onPointerDown={(event) => start(event, edge)}
              onPointerMove={preview}
              onPointerUp={() => finish()}
              onPointerCancel={() => finish(true)}
              onLostPointerCapture={() => finish(true)}
            />
          ))}
        </>
      )}
    </div>
  );
}
