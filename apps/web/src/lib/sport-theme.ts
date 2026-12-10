import type { SportId } from "@coach/core";

/** Temas visuales disponibles: uno por deporte del catálogo (ver globals.css, ADR 0007 y ADR 0019 §5). */
export const SPORT_THEMES = ["swimming", "tennis", "football", "hiking", "running", "gym", "bodyweight"] as const;
export type SportTheme = (typeof SPORT_THEMES)[number];

/**
 * - `title`: el titular de la semana en Hoy.
 * - `fills`: qué pasa en el dibujo al llegar al 100% (se usa en las explicaciones de las láminas).
 * - `onDrawing`: color del texto y del botón (i) sobre el dibujo (claro en fondos oscuros, oscuro en los claros).
 */
const THEMES: Record<SportTheme, { title: string; fills: string; onDrawing: string }> = {
  swimming: { title: "Semana de agua", fills: "La piscina se llena", onDrawing: "text-[#0b3a53]" },
  tennis: { title: "Semana de cancha", fills: "La cancha se termina de trazar", onDrawing: "text-white" },
  football: { title: "Semana de pasto", fills: "La cancha se termina de trazar", onDrawing: "text-white" },
  hiking: { title: "Semana de cerro", fills: "Llegas a la cumbre", onDrawing: "text-[#2e2110]" },
  running: { title: "Semana de pista", fills: "Completas la vuelta a la pista", onDrawing: "text-white" },
  gym: { title: "Semana de fierros", fills: "La barra queda cargada", onDrawing: "text-white" },
  bodyweight: { title: "Semana de colchoneta", fills: "La colchoneta se desenrolla entera", onDrawing: "text-white" },
};

const isTheme = (s: string): s is SportTheme => (SPORT_THEMES as readonly string[]).includes(s);

/** Cada deporte del catálogo tiene su tema; uno desconocido (o ninguno) usa el de natación. */
export function themeFor(sport: SportId | null): SportTheme {
  return sport !== null && isTheme(sport) ? sport : "swimming";
}

export function themeInfo(theme: SportTheme) {
  return THEMES[theme];
}
