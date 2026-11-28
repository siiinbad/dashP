import type { CSSProperties } from "react";
import type { Settings, ThemeColors } from "../../shared/types";
import { defaultColors, isHexColor, palette } from "../../shared/appearance";
import { Logo } from "../components/Logo";

const presets = [
  { name: "Monochrome", dark: {}, light: {} },
  {
    name: "Garden",
    dark: { accent: "#b5eb9a", background: "#101411" },
    light: { accent: "#3f7228", background: "#f4f6f1" },
  },
  {
    name: "Ocean",
    dark: { accent: "#8dbbff", background: "#111a29" },
    light: { accent: "#235eb5", background: "#edf4ff" },
  },
  {
    name: "Violet",
    dark: { accent: "#c6a2ff", background: "#1b1426" },
    light: { accent: "#7540b6", background: "#f5effc" },
  },
  {
    name: "Ember",
    dark: { accent: "#ffb48b", background: "#261913" },
    light: { accent: "#a64a20", background: "#fff2e9" },
  },
];
export function ColorControls({
  theme,
  colors,
  change,
}: {
  theme: Settings["theme"];
  colors: ThemeColors;
  change: (colors: ThemeColors) => void;
}) {
  const defaults = defaultColors(theme);
  const current = { ...defaults, ...colors };
  return (
    <fieldset className="color-settings">
      <legend>Workspace colors</legend>
      <p className="muted">Choose a preset or your own colors.</p>
      <div className="color-presets" aria-label="Color presets">
        {presets.map((preset) => {
          const value = { ...defaults, ...preset[theme] };
          return (
            <button
              key={preset.name}
              type="button"
              aria-pressed={
                current.accent.toLowerCase() === value.accent.toLowerCase() &&
                current.background.toLowerCase() ===
                  value.background.toLowerCase()
              }
              onClick={() => change({ ...preset[theme] })}
            >
              <span
                className="color-dot"
                style={{
                  background: value.accent,
                  boxShadow: `inset 0 0 0 4px ${value.background}`,
                }}
              />
              {preset.name}
            </button>
          );
        })}
      </div>
      <div className="form-grid">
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
                aria-label={`${label} color picker`}
                value={isHexColor(current[key]) ? current[key] : defaults[key]}
                onChange={(e) => change({ ...colors, [key]: e.target.value })}
              />
              <input
                aria-label={`${label} hex`}
                value={current[key]}
                required
                pattern="#[0-9a-fA-F]{6}"
                maxLength={7}
                title="Use a six-digit hex color, like #7c9cff"
                spellCheck={false}
                onChange={(e) => change({ ...colors, [key]: e.target.value })}
              />
            </span>
          </label>
        ))}
      </div>
      <div
        className="color-preview"
        aria-label="Color preview"
        style={palette(theme, colors) as CSSProperties}
      >
        <div className="color-preview-heading">
          <Logo />
          <span className="eyebrow">YOUR WORKSPACE</span>
        </div>
        <div className="color-preview-card">
          <strong>Make something great.</strong>
          <span className="muted">One task at a time.</span>
          <div className="progress-track">
            <span style={{ width: "64%" }} />
          </div>
          <span className="preview-button">Your next step</span>
        </div>
      </div>
      <div className="row wrap">
        <button type="button" onClick={() => change({})}>
          Reset {theme} colors
        </button>
        <small>Text and card shades adjust for readability.</small>
      </div>
    </fieldset>
  );
}
