// Qué función presentar en Inicio (ADR 0045). Puro: recibe lo que detecta el navegador. De a una, en el orden en que sirve.
import type { NotificationsView } from "./push/view";
import type { InstallView } from "./pwa/install";

export const TIPS = ["install", "notifications", "calendar", "coach"] as const;
export type Tip = (typeof TIPS)[number];

export function nextTip(e: {
  /** Teléfono o tablet: en un computador no se insiste con instalar. */
  mobile: boolean;
  install: InstallView;
  notifications: NotificationsView;
  /** null: no se pudo saber. */
  hasCalendar: boolean | null;
  /** Ya registró algo: antes de eso, lo primero es la primera sesión. */
  hasLogs: boolean;
  dismissed: readonly Tip[];
}): Tip | null {
  const open: Record<Tip, boolean> = {
    install: e.mobile && e.install !== "installed",
    notifications: e.notifications === "off",
    calendar: e.hasLogs && e.hasCalendar === false,
    coach: e.hasLogs,
  };
  return TIPS.find((t) => open[t] && !e.dismissed.includes(t)) ?? null;
}

/** Una clave por cuenta: lo que descartó otra persona en este teléfono no cuenta para ti. */
export const tipsKey = (userId: string) => `sugerencias-vistas-${userId}`;

/** Lo guardado en el navegador puede venir alterado. */
export function parseDismissed(raw: string | null): Tip[] {
  try {
    const x: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(x) ? TIPS.filter((t) => x.includes(t)) : [];
  } catch {
    return [];
  }
}
