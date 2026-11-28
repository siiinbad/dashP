import { useLayoutEffect } from "react";
import type { Settings, ThemeColors } from "../../shared/types";
import { palette } from "../../shared/appearance";
import { logoIconUrl } from "../assets/logo";

export function useAppearance(settings?: Settings, overrides?: ThemeColors) {
  const theme = settings?.theme;
  const accent =
    overrides?.accent ?? (theme ? settings?.colors[theme].accent : undefined);
  const background =
    overrides?.background ??
    (theme ? settings?.colors[theme].background : undefined);
  useLayoutEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    const colors = palette(settings.theme, { accent, background });
    for (const [name, value] of Object.entries(colors)) {
      root.style.setProperty(name, value);
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon)
      icon.href = logoIconUrl(colors["--logo-ink"], colors["--logo-cutout"]);
  }, [theme, accent, background]);
}
