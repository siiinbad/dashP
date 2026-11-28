import type { Settings, ThemeColors } from "./types";

const defaults = {
  dark: {
    bg: "#0a0a0a",
    sidebar: "#080808",
    surface: "#111111",
    "surface-hover": "#1c1c1c",
    input: "#0e0e0e",
    border: "#303030",
    text: "#f5f5f5",
    muted: "#a3a3a3",
    subtle: "#969696",
    accent: "#f5f5f5",
    "accent-text": "#0a0a0a",
    track: "#272727",
    red: "#f0f0f0",
    amber: "#c7c7c7",
    blue: "#b5b5b5",
    shadow: "0 16px 48px #0008",
  },
  light: {
    bg: "#f2f2f2",
    sidebar: "#eaeaea",
    surface: "#ffffff",
    "surface-hover": "#f4f4f4",
    input: "#fafafa",
    border: "#cecece",
    text: "#111111",
    muted: "#626262",
    subtle: "#626262",
    accent: "#171717",
    "accent-text": "#ffffff",
    track: "#e0e0e0",
    red: "#242424",
    amber: "#454545",
    blue: "#4a4a4a",
    shadow: "0 16px 48px #0002",
  },
};
export const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, amount: number) => {
  const target = rgb(b);
  return `#${rgb(a)
    .map((v, i) =>
      Math.round(v + (target[i] - v) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
const luminance = (hex: string) =>
  rgb(hex)
    .map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    })
    .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
const minimumContrast = (color: string, backgrounds: string[]) =>
  Math.min(...backgrounds.map((bg) => contrast(color, bg)));
const foreground = (backgrounds: string[]) =>
  minimumContrast("#000000", backgrounds) >=
  minimumContrast("#ffffff", backgrounds)
    ? "#000000"
    : "#ffffff";
function readable(color: string, backgrounds: string[]) {
  const target = foreground(backgrounds);
  for (let step = 0; step <= 100; step++) {
    const candidate = mix(color, target, step / 100);
    if (minimumContrast(candidate, backgrounds) >= 4.5) return candidate;
  }
  return target;
}
export function defaultColors(theme: Settings["theme"]) {
  return { accent: defaults[theme].accent, background: defaults[theme].bg };
}
export function palette(
  theme: Settings["theme"],
  colors: ThemeColors = {},
): Record<string, string> {
  const values = { ...defaults[theme] };
  const background =
    colors.background && isHexColor(colors.background)
      ? colors.background
      : undefined;
  const accent =
    colors.accent && isHexColor(colors.accent) ? colors.accent : undefined;
  if (background) {
    const text = foreground([background]);
    const shade = (amount: number) => {
      const result = mix(background, text, amount);
      return contrast(text, result) >= 4.5 ? result : background;
    };
    values.bg = background;
    values.sidebar = mix(
      background,
      text === "#ffffff" ? "#000000" : "#ffffff",
      0.12,
    );
    values.surface = shade(0.04);
    values["surface-hover"] = shade(0.08);
    values.input = shade(0.02);
    values.track = shade(0.12);
    values.border = shade(0.18);
    values.text = text;
    const backgrounds = [
      values.bg,
      values.sidebar,
      values.surface,
      values["surface-hover"],
      values.input,
      values.track,
    ];
    values.muted = readable(mix(background, text, 0.62), backgrounds);
    values.subtle = values.muted;
    values.red = readable(defaults[theme].red, backgrounds);
    values.amber = readable(defaults[theme].amber, backgrounds);
    values.blue = readable(defaults[theme].blue, backgrounds);
    values.shadow =
      text === "#ffffff" ? "0 18px 70px #0005" : "0 18px 70px #0002";
  }
  if (accent) values.accent = accent;
  const backgrounds = [
    values.bg,
    values.surface,
    values.sidebar,
    values.input,
    values["surface-hover"],
    values.track,
  ];
  const ink = readable(values.accent, backgrounds);
  if (accent || background) values["accent-text"] = foreground([values.accent]);
  return {
    ...Object.fromEntries(
      Object.entries(values).map(([key, value]) => [`--${key}`, value]),
    ),
    "--accent-ink": ink,
    "--logo-ink": ink,
    "--logo-cutout": values.bg,
    "--palette-scheme":
      foreground([values.bg]) === "#ffffff" ? "dark" : "light",
  };
}
