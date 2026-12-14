// El tema del último deporte que viste, para pintar la pantalla de carga antes de que el servidor lo sepa.
// Solo guarda el nombre del tema (p. ej. "tennis"), nada personal.
import { SPORT_THEMES, type SportTheme } from "./sport-theme";

export const THEME_COOKIE = "toro-theme";

export function themeFromCookie(value: string | undefined): SportTheme {
  return value && (SPORT_THEMES as readonly string[]).includes(value) ? (value as SportTheme) : "swimming";
}
