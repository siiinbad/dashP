import type { CSSProperties } from "react";
import { logoSvg } from "../assets/logo";

export function Logo({
  className = "",
  surface = "bg",
}: {
  className?: string;
  surface?: "bg" | "sidebar" | "surface";
}) {
  return (
    <span
      className={`brand-mark ${className}`}
      aria-hidden="true"
      style={{ "--logo-cutout": `var(--${surface})` } as CSSProperties}
      dangerouslySetInnerHTML={{ __html: logoSvg }}
    />
  );
}
