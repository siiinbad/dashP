import { MonitorUp, X } from "lucide-react";
import { useState } from "react";
import {
  MAX_DESKTOP_WIDGETS,
  type DesktopWidgetType,
} from "../../shared/types";
import { useApp } from "../app/context";
import { Modal } from "../components/UI";
import { widgetInfo } from "../dashboard/widgets";
import { PlasmaWidgetControls } from "./PlasmaWidget";

export function DesktopWidgetPicker({ close }: { close: () => void }) {
  const { data, run } = useApp();
  const pinned = data.widgets.filter((widget) => widget.config.desktop);
  const count = pinned.length + data.desktop_widgets.length;
  const [type, setType] = useState<DesktopWidgetType>(
    data.projects.length ? "project" : "overall",
  );
  const [projectId, setProjectId] = useState(data.projects[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Widgets on your desktop" close={close}>
      <PlasmaWidgetControls />
      <details open={window.dashp.platform !== "linux"}>
        <summary>Floating widget windows</summary>
        <p className="muted">
          Place your project progress on the desktop. Widgets stay on screen
          with the dashboard closed. Drag the top edge to move a widget. Its
          settings let you choose its size and colors.
        </p>
        <form
          className="form-stack desktop-create"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            void run(async () => {
              await window.dashp.addDesktopWidget(
                type,
                type === "project" ? { projectId } : {},
              );
              close();
            }).finally(() => setBusy(false));
          }}
        >
          <h3>Place a new widget</h3>
          <label>
            Widget
            <select
              aria-label="Desktop widget type"
              value={type}
              onChange={(event) =>
                setType(event.target.value as DesktopWidgetType)
              }
            >
              <option value="project">Project progress</option>
              <option value="overall">Overall progress</option>
              <option value="notes">Notes</option>
            </select>
          </label>
          {type === "project" && (
            <label>
              Project
              <select
                aria-label="Desktop widget project"
                value={projectId}
                required
                onChange={(event) => setProjectId(event.target.value)}
              >
                <option value="" disabled>
                  Choose a project
                </option>
                {data.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                    {project.is_missing ? " · Missing" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            className="primary"
            type="submit"
            disabled={
              busy ||
              count >= MAX_DESKTOP_WIDGETS ||
              (type === "project" && !projectId)
            }
          >
            <MonitorUp size={15} />
            {busy ? "Placing…" : "Place on desktop"}
          </button>
          <small>
            The dashboard hides after placing. Use the widget’s dashboard button
            to return.
          </small>
        </form>
        {!!count && (
          <button
            className="desktop-show"
            onClick={() => {
              close();
              void run(() => window.dashp.showDesktop());
            }}
          >
            Show desktop widgets
          </button>
        )}
        <div className="desktop-picker-list">
          {data.desktop_widgets.map((item) => {
            const name =
              data.projects.find(
                (project) => project.id === item.config.projectId,
              )?.name ?? widgetInfo[item.widget_type][0];
            return (
              <div key={item.id} className="desktop-picker-row">
                <div>
                  <strong>{name}</strong>
                  <small>Desktop widget · independent of your boards</small>
                </div>
                <button
                  onClick={() =>
                    void run(() => window.dashp.pinWidget(item.id))
                  }
                >
                  Show
                </button>
                <button
                  className="icon-button"
                  aria-label={`Remove desktop ${name}`}
                  onClick={() =>
                    void run(() => window.dashp.unpinWidget(item.id))
                  }
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}
          {data.widgets.map((widget) => {
            const project =
              widget.config.projectId &&
              data.projects.find(
                (project) => project.id === widget.config.projectId,
              );
            const board = data.dashboards.find(
              (board) => board.id === widget.dashboard_id,
            );
            return (
              <div key={widget.id} className="desktop-picker-row">
                <div>
                  <strong>
                    {project ? project.name : widgetInfo[widget.widget_type][0]}
                  </strong>
                  <small>
                    {board?.name} · {widgetInfo[widget.widget_type][0]}
                  </small>
                </div>
                <button
                  onClick={() =>
                    void run(
                      () => window.dashp.pinWidget(widget.id),
                      "Widget opened on desktop",
                    )
                  }
                  disabled={
                    !widget.config.desktop && count >= MAX_DESKTOP_WIDGETS
                  }
                >
                  <MonitorUp size={14} />
                  {widget.config.desktop ? "Show" : "Pin"}
                </button>
                {widget.config.desktop && (
                  <button
                    className="icon-button"
                    aria-label={`Unpin ${project ? project.name : widgetInfo[widget.widget_type][0]}`}
                    onClick={() =>
                      void run(() => window.dashp.unpinWidget(widget.id))
                    }
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="muted desktop-picker-help">
          {count} of {MAX_DESKTOP_WIDGETS} desktop widgets open. Removing a
          desktop widget keeps your project data. Dashboard cards stay on their
          boards. Quit dashP from a widget’s power button or the File menu.
        </p>
      </details>
    </Modal>
  );
}
