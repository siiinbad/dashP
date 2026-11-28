import { writeFileSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Snapshot } from "../../shared/types";
import { desktopProjects } from "../../shared/desktop-projects";
import { palette } from "../../shared/appearance";
export function plasmaSnapshot(snapshot: Snapshot) {
  const theme = snapshot.settings.theme;
  const colors = palette(theme, snapshot.settings.colors[theme]);
  return {
    version: 1,
    ...desktopProjects(snapshot),
    colors: {
      background: colors["--bg"],
      accent: colors["--accent"],
      text: colors["--text"],
      muted: colors["--muted"],
      border: colors["--border"],
      track: colors["--track"],
    },
  };
}
export function writePlasmaSnapshot(folder: string, snapshot: Snapshot) {
  const data = plasmaSnapshot(snapshot);
  const file = path.join(folder, "plasma-data.json"),
    temporary = `${file}.${randomUUID()}.tmp`;
  const bytes = JSON.stringify({
    ...data,
    updatedAt: new Date().toISOString(),
  });
  if (Buffer.byteLength(bytes) > 16 * 1024 * 1024)
    throw new Error(
      "The native widget snapshot exceeds 16 MB. The previous saved snapshot was retained.",
    );
  try {
    writeFileSync(temporary, bytes, { mode: 0o600 });
    renameSync(temporary, file);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {}
    throw error;
  }
  return JSON.stringify(data);
}
