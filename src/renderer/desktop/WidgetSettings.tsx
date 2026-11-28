import { useState } from "react";
import type { WidgetConfig, WidgetType, DesktopSize } from "../../shared/types";
import { defaultColors, isHexColor } from "../../shared/appearance";
import { useApp } from "../app/context";

export function DesktopWidgetSettings({
  config,
  type,
  save,
  close,
  size,
}: {
  config: WidgetConfig;
  type: WidgetType;
  save: (
    config: Omit<WidgetConfig, "desktop">,
    size?: DesktopSize,
  ) => Promise<boolean>;
  close: () => void;
  size?: DesktopSize;
}) {
  const { data } = useApp();
  const [projectId, setProjectId] = useState(config.projectId ?? "");
  const [custom, setCustom] = useState(
    Boolean(config.colors?.accent || config.colors?.background),
  );
  const defaults = {
    ...defaultColors(data.settings.theme),
    ...data.settings.colors[data.settings.theme],
  };
  const [colors, setColors] = useState({ ...defaults, ...config.colors });
  const [busy, setBusy] = useState(false);
  const [width, setWidth] = useState(size?.width ?? 380);
  const [height, setHeight] = useState(size?.height ?? 400);
  return (
    <form
      className="form-stack desktop-settings"
      aria-label="Desktop widget settings"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        void save(
          {
            ...(type === "project" ? { projectId } : {}),
            colors: custom ? colors : {},
          },
          size ? { width, height } : undefined,
        )
          .then((ok) => {
            if (ok) close();
          })
          .finally(() => setBusy(false));
      }}
    >
      <h2>Widget settings</h2>
      {type === "project" && (
        <label>
          Project
          <select
            aria-label="Widget project"
            value={projectId}
            required
            onChange={(event) => setProjectId(event.target.value)}
          >
            <option disabled value="">
              Choose a project
            </option>
            {data.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="row">
        <input
          type="checkbox"
          checked={!custom}
          onChange={(event) => setCustom(!event.target.checked)}
        />
        Use workspace colors
      </label>
      {size && (
        <div className="form-grid">
          <label>
            Width
            <input
              type="number"
              aria-label="Widget width"
              min={300}
              max={2400}
              step={1}
              required
              value={width}
              onChange={(event) => setWidth(Number(event.target.value))}
            />
          </label>
          <label>
            Height
            <input
              type="number"
              aria-label="Widget height"
              min={240}
              max={1800}
              step={1}
              required
              value={height}
              onChange={(event) => setHeight(Number(event.target.value))}
            />
          </label>
        </div>
      )}
      <p className="muted">Custom colors apply only to this desktop widget.</p>
      {(
        [
          ["accent", "Accent"],
          ["background", "Background"],
        ] as const
      ).map(([key, label]) => (
        <label key={key}>
          {label}
          <span className="color-input-row">
            <input
              type="color"
              aria-label={`Widget ${label.toLowerCase()} color picker`}
              value={isHexColor(colors[key]) ? colors[key] : defaults[key]}
              disabled={!custom}
              onChange={(event) =>
                setColors({ ...colors, [key]: event.target.value })
              }
            />
            <input
              aria-label={`Widget ${label.toLowerCase()} hex`}
              required
              pattern="#[0-9a-fA-F]{6}"
              maxLength={7}
              spellCheck={false}
              title="Use a six-digit hex color, like #7c9cff"
              disabled={!custom}
              value={colors[key]}
              onChange={(event) =>
                setColors({ ...colors, [key]: event.target.value })
              }
            />
          </span>
        </label>
      ))}
      <div className="row wrap">
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save widget settings"}
        </button>
      </div>
    </form>
  );
}
