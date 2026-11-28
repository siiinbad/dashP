export interface GridRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function widgetPageLayout(width: number, height: number) {
  const columns = Math.max(1, Math.min(3, Math.floor((width + 10) / 310)));
  const rows = Math.max(1, Math.min(2, Math.floor((height + 10) / 290)));
  return { columns, rows, capacity: columns * rows };
}

export function openWidgetPosition(
  occupied: readonly GridRectangle[],
  width: number,
  height: number,
  columns = 12,
) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > columns
  )
    throw new Error("Widget dimensions must fit the grid");
  // A free rectangle can start at the top or at the bottom edge of an existing one.
  const rows = [
    ...new Set([0, ...occupied.map((item) => item.y + item.height)]),
  ].sort((a, b) => a - b);
  for (const y of rows) {
    for (let x = 0; x <= columns - width; x++) {
      if (
        occupied.every(
          (item) =>
            x + width <= item.x ||
            x >= item.x + item.width ||
            y + height <= item.y ||
            y >= item.y + item.height,
        )
      )
        return { x, y };
    }
  }
  throw new Error("No space available for this widget");
}

export function packWidgets<T extends GridRectangle>(
  widgets: readonly T[],
  columns = 12,
): T[] {
  const placed: GridRectangle[] = [];
  const positions = new Map<T, { x: number; y: number }>();
  for (const widget of [...widgets].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const position = openWidgetPosition(
      placed,
      widget.width,
      widget.height,
      columns,
    );
    positions.set(widget, position);
    placed.push({ ...widget, ...position });
  }
  return widgets.map((widget) => ({ ...widget, ...positions.get(widget)! }));
}
