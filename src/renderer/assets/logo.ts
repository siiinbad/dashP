import source from "../../../resources/icon.svg?raw";
import { isHexColor } from "../../shared/appearance";

// This is the reviewed, bundled vector asset, never markup from project data.
export const logoSvg = source;

export function logoIconUrl(ink: string, cutout: string) {
  if (!isHexColor(ink) || !isHexColor(cutout))
    throw new Error("Logo colors must be six-digit hex values");
  let part = 0;
  const svg = source.replace(
    /fill="[^"]*"/g,
    () => `fill="${part++ === 0 ? ink : cutout}"`,
  );
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
