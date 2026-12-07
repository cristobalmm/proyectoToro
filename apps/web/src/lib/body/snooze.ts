import { isIsoDate } from "@coach/core";

/**
 * Cookie "Ahora no" del recordatorio de pesaje: `<id de usuario>:<YYYY-MM-DD>`.
 * Lleva el usuario para que, en un equipo compartido, posponer no afecte a otra cuenta.
 */
export const WEIGH_SNOOZE_COOKIE = "weigh_snooze";

export function snoozeCookieValue(userId: string, until: string): string {
  return `${userId}:${until}`;
}

/** La fecha guardada, solo si la cookie es de este usuario y la fecha es válida. */
export function snoozedUntilFor(cookie: string | undefined, userId: string): string | null {
  if (!cookie) return null;
  const sep = cookie.lastIndexOf(":");
  const date = cookie.slice(sep + 1);
  return sep > 0 && cookie.slice(0, sep) === userId && isIsoDate(date) ? date : null;
}
