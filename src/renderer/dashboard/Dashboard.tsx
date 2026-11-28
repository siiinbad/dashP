import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus, RotateCcw, Shapes, PanelsTopLeft } from "lucide-react";
import type { Widget, WidgetType } from "../../shared/types";
import { widgetTypes } from "../../shared/types";
import { useApp } from "../app/context";
import { Empty, Modal } from "../components/UI";
import { WidgetGrid } from "./WidgetGrid";
import { WidgetPages } from "./WidgetPages";
import { widgetInfo } from "./widgets";
import { openWidgetPosition, packWidgets } from "../../shared/widget-layout";

export function Dashboard({ editing }: { editing: boolean }) {
  const { data, run } = useApp();
  const boardId = data.settings.active_dashboard_id ?? data.dashboards[0].id;
  const source = data.widgets.filter((w) => w.dashboard_id === boardId);
  const [widgets, setWidgets] = useState(source);
  const latest = useRef(widgets);
  latest.current = widgets;
  const [picker, setPicker] = useState(false);
  const [config, setConfig] = useState<Widget | null>(null);
  const [reset, setReset] = useState(false);
  const [pageStart, setPageStart] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (container.current) container.current.scrollTop = 0;
  }, [editing]);
  const signature = JSON.stringify(source);
  useEffect(() => {
    setWidgets(source);
  }, [signature]);
  const save = (next: Widget[]) => {
    setWidgets(next);
    latest.current = next;
    void run(() => window.dashp.saveLayout(boardId, next));
  };
  const add = (type: WidgetType) => {
    const timestamp = new Date().toISOString();
    const height = type === "project" ? 7 : 5;
    setPageStart(latest.current.length);
    save([
      ...latest.current,
      {
        id: crypto.randomUUID(),
        dashboard_id: boardId,
        widget_type: type,
        ...openWidgetPosition(latest.current, 4, height),
        width: 4,
        height,
        config:
          type === "project" && data.projects[0]
            ? { projectId: data.projects[0].id }
            : { count: 6 },
        created_at: timestamp,
        updated_at: timestamp,
      },
    ]);
    setPicker(false);
  };
  return (
    <div ref={container} className={`dashboard ${editing ? "is-editing" : ""}`}>
      {editing && (
        <div className="edit-toolbar">
          <span>
            <Shapes size={16} />
            Layout unlocked. Drag, resize, or add widgets.
          </span>
          <div className="row">
            <button
              onClick={() => save(packWidgets(latest.current))}
              disabled={!widgets.length}
            >
              <PanelsTopLeft size={14} />
              Pack widgets
            </button>
            <button onClick={() => setReset(true)}>
              <RotateCcw size={14} />
              Reset layout
            </button>
            <button className="primary" onClick={() => setPicker(true)}>
              <Plus size={16} />
              Add widget
            </button>
          </div>
        </div>
      )}
      {!data.projects.length && (
        <div className="banner">
          <span>
            No projects found yet. Put software project folders inside your
            selected directory, then rescan.
          </span>
        </div>
      )}
      <div className="board-heading">
        <h2>{data.dashboards.find((board) => board.id === boardId)?.name}</h2>
        <span>
          {widgets.length.toString().padStart(2, "0")} WIDGETS /{" "}
          {editing ? "EDITING" : "OVERVIEW"}
        </span>
      </div>
      {widgets.length ? (
        editing ? (
          <WidgetGrid
            widgets={widgets}
            editing={editing}
            change={save}
            configure={setConfig}
          />
        ) : (
          <WidgetPages
            widgets={widgets}
            configure={setConfig}
            start={pageStart}
            changePage={setPageStart}
          />
        )
      ) : (
        <div className="empty-board">
          <Shapes size={36} />
          <h2>A fresh canvas.</h2>
          <Empty>Add a few widgets and make this space yours.</Empty>
          <button className="primary" onClick={() => setPicker(true)}>
            <Plus size={16} />
            Add your first widget
          </button>
        </div>
      )}
      {picker && (
        <Modal
          title="Make it your dashboard"
          close={() => setPicker(false)}
          wide
        >
          <p className="muted">Pick a widget. Add as many as you need.</p>
          <div className="widget-picker">
            {widgetTypes.map((type) => (
              <button key={type} onClick={() => add(type)}>
                <span className="picker-symbol">
                  {type === "overall"
                    ? "◔"
                    : type === "project"
                      ? "▣"
                      : type === "notes"
                        ? "≡"
                        : "+"}
                </span>
                <strong>{widgetInfo[type][0]}</strong>
                <span>{widgetInfo[type][1]}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {config && (
        <Modal
          title={`${widgetInfo[config.widget_type][0]} settings`}
          close={() => setConfig(null)}
        >
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const { desktop, text, ...options } = config.config;
                await window.dashp.updateWidgetConfig(config.id, options);
                await window.dashp.saveLayout(
                  boardId,
                  latest.current.map((w) =>
                    w.id === config.id
                      ? {
                          ...w,
                          x: config.x,
                          y: config.y,
                          width: config.width,
                          height: config.height,
                        }
                      : w,
                  ),
                );
                setConfig(null);
              });
            }}
          >
            {config.widget_type === "project" && (
              <label>
                Project
                <select
                  required
                  value={config.config.projectId ?? ""}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      config: { ...config.config, projectId: e.target.value },
                    })
                  }
                >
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
            )}
            {["next", "due", "blocked", "recent", "launcher"].includes(
              config.widget_type,
            ) && (
              <label>
                Items to show
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={config.config.count ?? 6}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      config: {
                        ...config.config,
                        count: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            )}
            {editing && (
              <>
                <p className="muted">
                  Drag or resize on the board, or enter grid coordinates here.
                  The grid has 12 columns.
                </p>
                <div className="form-grid">
                  {(["x", "y", "width", "height"] as const).map((field) => (
                    <label key={field}>
                      {field[0].toUpperCase() + field.slice(1)}
                      <input
                        type="number"
                        required
                        min={field === "width" ? 2 : field === "height" ? 3 : 0}
                        max={
                          field === "x"
                            ? 11
                            : field === "width"
                              ? 12
                              : field === "height"
                                ? 30
                                : 10000
                        }
                        value={config[field]}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            [field]: Number(e.target.value),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </>
            )}
            <button
              type="submit"
              className="primary"
              disabled={config.x + config.width > 12}
            >
              Save widget
            </button>
            {config.x + config.width > 12 && (
              <small className="error-text">
                Position plus width must fit within 12 columns.
              </small>
            )}
          </form>
        </Modal>
      )}
      {reset && (
        <Modal title="Reset this board?" close={() => setReset(false)}>
          <p className="muted">
            This replaces this board’s widgets and scratch-pad notes with the
            default layout. Projects and tasks are kept.
          </p>
          <div className="modal-actions">
            <button onClick={() => setReset(false)}>Cancel</button>
            <button
              className="primary"
              onClick={() =>
                void run(async () => {
                  await window.dashp.resetLayout(boardId);
                  setReset(false);
                })
              }
            >
              Reset layout
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
