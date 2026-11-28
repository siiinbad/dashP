import type { Tile, TileDisplay, TileEdge } from "../../shared/tiles";
export const CELL = 150;
export const GAP = 10;
export const PITCH = CELL + GAP;
export const pixels = (span: number) => span * PITCH - GAP;
export const capacity = (display: TileDisplay) => ({
  cols: Math.max(0, Math.floor((display.width + GAP) / PITCH)),
  rows: Math.max(0, Math.floor((display.height + GAP) / PITCH)),
});
export function bounds(tile: Tile, display: TileDisplay) {
  return {
    x: display.x + tile.col * PITCH,
    y: display.y + tile.row * PITCH,
    width: pixels(tile.cols),
    height: pixels(tile.rows),
  };
}
export function overlap(a: Tile, b: Tile) {
  return (
    a.displayId === b.displayId &&
    a.col < b.col + b.cols &&
    a.col + a.cols > b.col &&
    a.row < b.row + b.rows &&
    a.row + a.rows > b.row
  );
}
export function fits(tile: Tile, display: TileDisplay, others: Tile[]) {
  const grid = capacity(display);
  return (
    tile.cols >= 1 &&
    tile.rows >= 1 &&
    tile.cols <= 6 &&
    tile.rows <= 6 &&
    tile.col >= 0 &&
    tile.row >= 0 &&
    tile.col + tile.cols <= grid.cols &&
    tile.row + tile.rows <= grid.rows &&
    !others.some((other) => other.id !== tile.id && overlap(tile, other))
  );
}
export function firstFree(
  tile: Tile,
  display: TileDisplay,
  others: Tile[],
): Tile | null {
  const grid = capacity(display);
  for (let row = 0; row <= grid.rows - tile.rows; row++)
    for (let col = 0; col <= grid.cols - tile.cols; col++) {
      const candidate = { ...tile, displayId: display.id, col, row };
      if (fits(candidate, display, others)) return candidate;
    }
  return null;
}
export function restore(
  tiles: Tile[],
  displays: TileDisplay[],
  primaryId: string,
) {
  const placed: Tile[] = [],
    parked: Tile[] = [];
  for (const tile of tiles) {
    const display =
      displays.find((value) => value.id === tile.displayId) ??
      displays.find((value) => value.id === primaryId) ??
      displays[0];
    if (!display) {
      parked.push(tile);
      continue;
    }
    const grid = capacity(display);
    const sized = {
      ...tile,
      displayId: display.id,
      cols: Math.min(tile.cols, 6, grid.cols),
      rows: Math.min(tile.rows, 6, grid.rows),
    };
    if (!sized.cols || !sized.rows) {
      parked.push(tile);
      continue;
    }
    const clamped = {
      ...sized,
      col: Math.min(Math.max(0, tile.col), grid.cols - sized.cols),
      row: Math.min(Math.max(0, tile.row), grid.rows - sized.rows),
    };
    const candidate =
      tile.displayId === display.id && fits(clamped, display, placed)
        ? clamped
        : firstFree(sized, display, placed);
    if (candidate) placed.push(candidate);
    else parked.push(tile);
  }
  return { placed, parked };
}
export function resize(
  tile: Tile,
  edge: TileEdge,
  dx: number,
  dy: number,
  display: TileDisplay,
  others: Tile[],
) {
  const grid = capacity(display);
  const cols = Math.min(
    6,
    grid.cols,
    Math.max(
      1,
      tile.cols + (edge.includes("w") ? -dx : edge.includes("e") ? dx : 0),
    ),
  );
  const rows = Math.min(
    6,
    grid.rows,
    Math.max(
      1,
      tile.rows + (edge.includes("n") ? -dy : edge.includes("s") ? dy : 0),
    ),
  );
  let best = tile,
    area = 0;
  for (let w = 1; w <= cols; w++)
    for (let h = 1; h <= rows; h++) {
      if (
        (!edge.includes("w") && !edge.includes("e") && w !== tile.cols) ||
        (!edge.includes("n") && !edge.includes("s") && h !== tile.rows)
      )
        continue;
      const candidate = {
        ...tile,
        cols: w,
        rows: h,
        col: edge.includes("w") ? tile.col + tile.cols - w : tile.col,
        row: edge.includes("n") ? tile.row + tile.rows - h : tile.row,
      };
      if (w * h > area && fits(candidate, display, others)) {
        area = w * h;
        best = candidate;
      }
    }
  return best;
}
export function move(
  tile: Tile,
  x: number,
  y: number,
  display: TileDisplay,
  others: Tile[],
) {
  const grid = capacity(display);
  if (tile.cols > grid.cols || tile.rows > grid.rows) return tile;
  const candidate = {
    ...tile,
    displayId: display.id,
    col: Math.max(
      0,
      Math.min(grid.cols - tile.cols, Math.round((x - display.x) / PITCH)),
    ),
    row: Math.max(
      0,
      Math.min(grid.rows - tile.rows, Math.round((y - display.y) / PITCH)),
    ),
  };
  return fits(candidate, display, others) ? candidate : tile;
}
