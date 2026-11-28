import { Grip, Settings2, MonitorUp, X } from "lucide-react";
import type { Widget } from "../../shared/types";
import { useApp } from "../app/context";
import { WidgetContent, widgetInfo } from "./widgets";

export function WidgetCard({
  widget,
  index,
  editing = false,
  configure,
  remove,
  className = "",
}: {
  widget: Widget;
  index: number;
  editing?: boolean;
  configure: (widget: Widget) => void;
  remove?: () => void;
  className?: string;
}) {
  const { run } = useApp();
  return (
    <section
      className={`widget ${className}`}
      data-widget-id={widget.id}
      data-widget-type={widget.widget_type}
      aria-label={widgetInfo[widget.widget_type][0]}
    >
      <div className="widget-header">
        <div className="widget-drag">
          {editing && <Grip size={14} />}
          <span className="widget-index" aria-hidden="true">
            {(index + 1).toString().padStart(2, "0")}
          </span>
          <h2>{widgetInfo[widget.widget_type][0]}</h2>
        </div>
        <div className="widget-controls">
          <button
            className={`icon-button ${widget.config.desktop ? "desktop-pinned" : ""}`}
            aria-label={`${widget.config.desktop ? "Show" : "Pin"} ${widgetInfo[widget.widget_type][0]} ${widget.config.desktop ? "desktop widget" : "to desktop"}`}
            title={
              widget.config.desktop ? "Show desktop widget" : "Pin to desktop"
            }
            onClick={() =>
              void run(
                () => window.dashp.pinWidget(widget.id),
                "Widget opened on desktop",
              )
            }
          >
            <MonitorUp size={14} />
          </button>
          <button
            className="icon-button"
            aria-label={`Settings for ${widgetInfo[widget.widget_type][0]}`}
            onClick={() => configure(widget)}
          >
            <Settings2 size={14} />
          </button>
          {editing && (
            <button
              className="icon-button"
              aria-label={`Remove ${widgetInfo[widget.widget_type][0]}`}
              onClick={remove}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>
      <div className="widget-body">
        <WidgetContent
          widget={widget}
          save={(next) =>
            void run(() =>
              window.dashp.updateWidgetConfig(next.id, {
                text: next.config.text ?? "",
              }),
            )
          }
        />
      </div>
    </section>
  );
}
