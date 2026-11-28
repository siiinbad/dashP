import type { DesktopPlacement } from "../../shared/types";
export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function fitDesktopBounds(
  saved: DesktopPlacement,
  displays: Rectangle[],
): DesktopPlacement {
  if (!displays.length) return saved;
  const overlap = (display: Rectangle) =>
    Math.max(
      0,
      Math.min(display.x + display.width, saved.x + saved.width) -
        Math.max(display.x, saved.x),
    ) *
    Math.max(
      0,
      Math.min(display.y + display.height, saved.y + saved.height) -
        Math.max(display.y, saved.y),
    );
  const display = displays.reduce(
    (best, candidate) =>
      overlap(candidate) > overlap(best) ? candidate : best,
    displays[0],
  );
  const width = Math.min(
    Math.max(300, saved.width),
    Math.max(300, display.width),
  );
  const height = Math.min(
    Math.max(240, saved.height),
    Math.max(240, display.height),
  );
  return {
    ...saved,
    width,
    height,
    x: Math.round(
      Math.max(display.x, Math.min(saved.x, display.x + display.width - width)),
    ),
    y: Math.round(
      Math.max(
        display.y,
        Math.min(saved.y, display.y + display.height - height),
      ),
    ),
  };
}
