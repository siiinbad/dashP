import { useEffect, useState, type CSSProperties } from "react";
import { tileTypes, type TileType } from "../../shared/tiles";
import { defaultColors, palette } from "../../shared/appearance";
import { useTileState } from "./state";
const labels: Record<TileType, string> = {
  clock: "Clock",
  overall: "Overall progress",
  projects: "Project list",
  next: "Next steps",
};
export function TilePicker({ id }: { id: string }) {
  const { state, error, setError } = useTileState();
  const [type, setType] = useState<TileType>("overall");
  const [cols, setCols] = useState(2),
    [rows, setRows] = useState(2);
  const [displayId, setDisplay] = useState("");
  const [custom, setCustom] = useState(false),
    [accent, setAccent] = useState(defaultColors("dark").accent),
    [background, setBackground] = useState(defaultColors("dark").background),
    [opaque, setOpaque] = useState(false);
  const [busy, setBusy] = useState(false),
    [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (!state || initialized) return;
    const tile = state.tiles.find((tile) => tile.id === id),
      colors = {
        ...defaultColors(state.theme),
        ...state.colors,
        ...tile?.colors,
      };
    if (tile) {
      setType(tile.type);
      setCols(tile.cols);
      setRows(tile.rows);
      setOpaque(!!tile.opaque);
    }
    setDisplay(tile?.displayId ?? state.displays[0]?.id ?? "");
    setCustom(!!tile?.colors);
    setAccent(colors.accent);
    setBackground(colors.background);
    setInitialized(true);
  }, [state, id, initialized]);
  const display = state?.displays.find((item) => item.id === displayId);
  const maxCols = Math.min(6, Math.floor(((display?.width ?? 950) + 10) / 160)),
    maxRows = Math.min(6, Math.floor(((display?.height ?? 950) + 10) / 160));
  return (
    <main
      className="tile-picker"
      style={palette(state?.theme ?? "dark", state?.colors) as CSSProperties}
    >
      <span className="eyebrow">YOUR DESKTOP, YOUR WAY</span>
      <h1>{id === "new" ? "Add a tile" : "Tile settings"}</h1>
      <p className="muted">
        Small views of your projects, right on the desktop.
      </p>
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          void window.tiles
            .save({
              ...(id !== "new" ? { id } : {}),
              type,
              cols: Math.min(cols, maxCols),
              rows: Math.min(rows, maxRows),
              displayId,
              ...(custom ? { colors: { accent, background } } : {}),
              opaque,
            })
            .catch((e) => setError(e.message))
            .finally(() => setBusy(false));
        }}
      >
        <label>
          Tile type
          <select
            aria-label="Tile type"
            value={type}
            onChange={(e) => setType(e.target.value as TileType)}
          >
            {tileTypes.map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Display
          <select
            aria-label="Tile display"
            value={displayId}
            onChange={(e) => setDisplay(e.target.value)}
          >
            {state?.displays.map((display, i) => (
              <option key={display.id} value={display.id}>
                Display {i + 1} · {display.width} × {display.height}
              </option>
            ))}
          </select>
        </label>
        <div className="form-grid">
          <label>
            Columns
            <select
              aria-label="Tile columns"
              value={Math.min(cols, maxCols)}
              onChange={(e) => setCols(+e.target.value)}
            >
              {Array.from({ length: maxCols }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label>
            Rows
            <select
              aria-label="Tile rows"
              value={Math.min(rows, maxRows)}
              onChange={(e) => setRows(+e.target.value)}
            >
              {Array.from({ length: maxRows }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        <small>
          {Math.min(cols, maxCols) * 160 - 10} ×{" "}
          {Math.min(rows, maxRows) * 160 - 10} px · 150 px cells, 10 px gaps
        </small>
        <label className="row">
          <input
            type="checkbox"
            checked={custom}
            onChange={(e) => setCustom(e.target.checked)}
          />
          Use custom tile colors
        </label>
        {custom && (
          <div className="form-grid">
            <label>
              Accent
              <input
                aria-label="Tile accent"
                type="color"
                value={accent}
                onChange={(e) => setAccent(e.target.value)}
              />
            </label>
            <label>
              Background
              <input
                aria-label="Tile background"
                type="color"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
              />
            </label>
          </div>
        )}
        <label className="row">
          <input
            type="checkbox"
            checked={opaque}
            onChange={(e) => setOpaque(e.target.checked)}
          />
          Solid background
        </label>
        <small>
          Use a solid background if desktop transparency looks wrong on your
          display.
        </small>
        {error && (
          <p className="banner warning" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="primary"
          disabled={busy || !display || !maxCols || !maxRows}
        >
          {busy ? "Saving…" : id === "new" ? "Add tile" : "Save tile"}
        </button>
      </form>
      <p className="muted">
        Use the dashP tray menu → Edit layout to move or resize. Arrow keys move
        a selected tile; Shift + arrows resize.
      </p>
      {state?.notices.map((notice) => (
        <p className="banner warning" key={notice}>
          {notice}
        </p>
      ))}
    </main>
  );
}
