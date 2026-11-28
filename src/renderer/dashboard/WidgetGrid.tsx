import { useLayoutEffect, useRef } from "react";
import { GridStack, type GridStackWidget, type ColumnOptions } from "gridstack";
import "gridstack/dist/gridstack.min.css";
import type { Widget } from "../../shared/types";
import { WidgetCard } from "./WidgetCard";
import { openWidgetPosition } from "../../shared/widget-layout";

const responsiveLayout: ColumnOptions = (
  columns,
  previous,
  placed,
  remaining,
) => {
  for (const node of [...remaining].sort(
    (a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0),
  )) {
    const width = Math.min(
      columns,
      Math.max(
        Math.ceil(columns / 2),
        Math.round(((node.w ?? 4) * columns) / previous),
      ),
    );
    const position = openWidgetPosition(
      placed.map((item) => ({
        x: item.x ?? 0,
        y: item.y ?? 0,
        width: item.w ?? 1,
        height: item.h ?? 1,
      })),
      width,
      node.h ?? 1,
      columns,
    );
    Object.assign(node, position, { w: width });
    placed.push(node);
  }
};

export function WidgetGrid({
  widgets,
  editing,
  change,
  configure,
}: {
  widgets: Widget[];
  editing: boolean;
  change: (widgets: Widget[]) => void;
  configure: (w: Widget) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const grid = useRef<GridStack | null>(null);
  const latest = useRef({ widgets, editing, change });
  latest.current = { widgets, editing, change };
  const geometry = widgets
    .map((w) => `${w.id}:${w.x}:${w.y}:${w.width}:${w.height}`)
    .join(",");
  useLayoutEffect(() => {
    // Restore saved geometry before initializing; responsive layouts only affect the view.
    for (const child of element.current!.children) {
      const widget = latest.current.widgets.find(
        (item) => item.id === child.getAttribute("gs-id"),
      );
      if (widget) {
        for (const [attribute, value] of Object.entries({
          x: widget.x,
          y: widget.y,
          w: widget.width,
          h: widget.height,
        }))
          child.setAttribute(`gs-${attribute}`, String(value));
      }
    }
    const instance = GridStack.init(
      {
        column: 12,
        cellHeight: 44,
        margin: 5,
        float: false,
        animate: false,
        handle: ".widget-drag",
        disableDrag: !latest.current.editing,
        disableResize: !latest.current.editing,
        resizable: { handles: "se" },
      },
      element.current!,
    );
    grid.current = instance;
    // Load the original 12-column layout first so resizing back restores it exactly.
    instance.updateOptions({
      columnOpts: {
        columnMax: 12,
        breakpoints: [
          { w: 1000, c: 6 },
          { w: 560, c: 1 },
        ],
        breakpointForWindow: false,
        layout: responsiveLayout,
      },
    });
    instance.on("dragstop resizestop", () => {
      requestAnimationFrame(() => {
        if (!latest.current.editing) return;
        const saved = instance.save(
          false,
          false,
          undefined,
          12,
        ) as GridStackWidget[];
        latest.current.change(
          latest.current.widgets.map((w) => {
            const n = saved.find((n) => n.id === w.id);
            return n
              ? {
                  ...w,
                  x: n.x ?? w.x,
                  y: n.y ?? w.y,
                  width: n.w ?? w.width,
                  height: n.h ?? w.height,
                }
              : w;
          }),
        );
      });
    });
    return () => {
      instance.destroy(false);
      grid.current = null;
    };
  }, [geometry]);
  useLayoutEffect(() => {
    grid.current?.enableMove(editing);
    grid.current?.enableResize(editing);
  }, [editing, geometry]);
  return (
    <div ref={element} className={`grid-stack ${editing ? "editing" : ""}`}>
      {widgets.map((w, index) => (
        <div
          key={w.id}
          className="grid-stack-item"
          {...{
            "gs-id": w.id,
            "gs-x": w.x,
            "gs-y": w.y,
            "gs-w": w.width,
            "gs-h": w.height,
            "gs-min-w": 2,
            "gs-min-h": 3,
          }}
        >
          <WidgetCard
            widget={w}
            index={index}
            editing={editing}
            configure={configure}
            remove={() =>
              change(widgets.filter((widget) => widget.id !== w.id))
            }
            className="grid-stack-item-content"
          />
        </div>
      ))}
    </div>
  );
}
