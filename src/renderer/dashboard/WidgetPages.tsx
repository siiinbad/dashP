import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Widget } from "../../shared/types";
import { widgetPageLayout } from "../../shared/widget-layout";
import { WidgetCard } from "./WidgetCard";

export function WidgetPages({
  widgets,
  configure,
  start,
  changePage,
}: {
  widgets: Widget[];
  configure: (widget: Widget) => void;
  start: number;
  changePage: (start: number) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = grid.current!;
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { columns, rows, capacity } = widgetPageLayout(size.width, size.height);
  const total = Math.max(1, Math.ceil(widgets.length / capacity));
  const page = Math.min(Math.floor(start / capacity), total - 1);
  const first = page * capacity;
  const navigate = (next: number) => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && grid.current?.contains(focused))
      focused.blur();
    changePage(next * capacity);
  };
  return (
    <div className="widget-pages">
      <div
        ref={grid}
        className="widget-page-grid"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
        }}
      >
        {widgets.slice(first, first + capacity).map((widget, index) => (
          <WidgetCard
            key={widget.id}
            widget={widget}
            index={first + index}
            configure={configure}
          />
        ))}
      </div>
      <nav className="widget-pagination" aria-label="Widget pages">
        <span>
          {first + 1}–{Math.min(first + capacity, widgets.length)} of{" "}
          {widgets.length} widgets
        </span>
        <div className="row">
          <button
            aria-label="Previous widgets"
            disabled={page === 0}
            onClick={() => navigate(page - 1)}
          >
            <ChevronLeft size={15} />
            Previous
          </button>
          <span role="status" aria-live="polite">
            Page {page + 1} of {total}
          </span>
          <button
            aria-label="Next widgets"
            disabled={page === total - 1}
            onClick={() => navigate(page + 1)}
          >
            Next
            <ChevronRight size={15} />
          </button>
        </div>
      </nav>
    </div>
  );
}
