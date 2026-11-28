import { z } from "zod";
import { tileTypes, type TileFile } from "../../shared/tiles";
import { themeColorsSchema } from "../../shared/validation";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  openSync,
  closeSync,
  fsyncSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
export const tileSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum(tileTypes),
    cols: z.number().int().min(1).max(6),
    rows: z.number().int().min(1).max(6),
    col: z.number().int().min(0).max(100000),
    row: z.number().int().min(0).max(100000),
    displayId: z.string().min(1).max(100),
    colors: themeColorsSchema.optional(),
    opaque: z.boolean().optional(),
  })
  .strict();
export const tileFileSchema = z
  .object({
    version: z.literal(1),
    startOnLogin: z.boolean(),
    tiles: z.array(tileSchema).max(32),
  })
  .strict()
  .refine(
    (file) =>
      new Set(file.tiles.map((tile) => tile.id)).size === file.tiles.length,
    "Duplicate tile IDs",
  );
export class TileStorage {
  value: TileFile = { version: 1, startOnLogin: false, tiles: [] };
  signature = "";
  private writeError = "";
  constructor(
    readonly folder: string,
    private notice: (message: string) => void,
  ) {
    mkdirSync(folder, { recursive: true });
    if (!existsSync(this.filename)) return;
    try {
      this.reload();
    } catch (error) {
      if ((error as Error).message.startsWith("Newer tile layout")) {
        this.writeError = (error as Error).message;
        this.notice(this.writeError);
        return;
      }
      const backup = `${this.filename}.corrupt-${Date.now()}.bak`;
      // Preserve invalid bytes before allowing a fresh layout to be saved.
      try {
        renameSync(this.filename, backup);
      } catch {
        this.writeError = `Tile layout is unreadable and could not be backed up. It was left intact at ${this.filename}. Check file permissions.`;
        this.notice(this.writeError);
        return;
      }
      this.notice(
        `The tile layout could not be read. It was preserved at ${backup}. ${(error as Error).message}`,
      );
    }
  }
  get filename() {
    return path.join(this.folder, "tiles.json");
  }
  reload() {
    const bytes = readFileSync(this.filename, "utf8");
    if (bytes.length > 1024 * 1024) throw new Error("Tile layout exceeds 1 MB");
    if (bytes === this.signature) return false;
    const raw = JSON.parse(bytes);
    if (typeof raw?.version === "number" && raw.version > 1)
      throw new Error(
        "Newer tile layout format. Upgrade dashP to open it; the file has been left intact.",
      );
    const value = tileFileSchema.parse(raw);
    this.value = value;
    this.signature = bytes;
    return true;
  }
  save(value: TileFile) {
    if (this.writeError) throw new Error(this.writeError);
    const parsed = tileFileSchema.parse(value);
    const bytes = JSON.stringify(parsed, null, 2) + "\n";
    const temp = `${this.filename}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, bytes, { mode: 0o600 });
      const fd = openSync(temp, "r+");
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temp, this.filename);
      this.value = parsed;
      this.signature = bytes;
    } catch (error) {
      try {
        unlinkSync(temp);
      } catch {}
      throw error;
    }
  }
}
