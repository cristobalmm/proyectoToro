import type { SportId } from "@coach/core";

/** Temas visuales disponibles (ver globals.css y ADR 0007). */
export type SportTheme = "swimming" | "tennis";

const THEMES: Record<SportTheme, { title: string; progress: "pool" | "court" }> = {
  swimming: { title: "Semana de agua", progress: "pool" },
  tennis: { title: "Semana de cancha", progress: "court" },
};

/** Deportes sin tema propio (trote, peso corporal…) usan el tema por defecto. */
export function themeFor(sport: SportId | null): SportTheme {
  return sport === "tennis" ? "tennis" : "swimming";
}

export function themeInfo(theme: SportTheme) {
  return THEMES[theme];
}
