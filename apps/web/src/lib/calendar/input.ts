import type { CalendarKind } from "@coach/core";
import { normalizeIcsUrl, type CalendarProvider } from "./ics-url";

export const CALENDAR_KINDS: CalendarKind[] = ["exam", "quiz", "busy", "mixed"];
export const MAX_CALENDARS = 10;
export const MAX_LABEL = 40;

/** Cómo afecta cada tipo de calendario al plan (ADR 0012). Textos de UI. */
export const KIND_INFO: Record<CalendarKind, { label: string; help: string }> = {
  exam: { label: "Exámenes", help: "Ese día y el anterior, nada exigente. Hasta tu último examen de la semana, sesiones más cortas y sin exigencia." },
  quiz: { label: "Evaluaciones", help: "Ese día y el anterior, nada exigente." },
  busy: { label: "Ocupado", help: "No se ponen sesiones encima de sus eventos." },
  mixed: { label: "Mixto", help: "Vacaciones y viajes: fuera de casa. Eventos con hora: ocupado." },
};

export function isCalendarKind(v: unknown): v is CalendarKind {
  return typeof v === "string" && (CALENDAR_KINDS as string[]).includes(v);
}

export type CalendarField = "label" | "kind" | "url";
export type CalendarInputResult =
  | { ok: true; value: { label: string | null; kind: CalendarKind | null; url: string; provider: CalendarProvider } }
  | { ok: false; errors: { field: CalendarField; message: string }[] };

/** Valida lo que llega del formulario (no confiable). Nombre y tipo son opcionales: vacíos quedan en `null` y se proponen al leer el calendario. */
export function parseCalendarInput(raw: { label: unknown; kind: unknown; url: unknown }): CalendarInputResult {
  const errors: { field: CalendarField; message: string }[] = [];
  const label = typeof raw.label === "string" ? raw.label.trim().replace(/\s+/g, " ") : "";
  if (label.length > MAX_LABEL) errors.push({ field: "label", message: `Máximo ${MAX_LABEL} caracteres.` });

  const kind = isCalendarKind(raw.kind) ? raw.kind : null;
  if (kind === null && raw.kind) errors.push({ field: "kind", message: "Elige qué tipo de calendario es." });

  const url = normalizeIcsUrl(typeof raw.url === "string" ? raw.url : "");
  if (!url.ok) errors.push({ field: "url", message: url.reason });

  if (errors.length > 0 || !url.ok) return { ok: false, errors };
  return { ok: true, value: { label: label || null, kind, url: url.url, provider: url.provider } };
}

/** Nombres que no ayudan a distinguir un calendario de otro. */
const GENERIC = new Set(["calendar", "calendario", "untitled", "sin titulo"]);

/**
 * Nombre para un calendario que la persona no nombró: el del propio calendario o, si no sirve, el del proveedor.
 * Google llama al calendario principal como tu correo: ese nombre no se guarda.
 */
export function pickLabel(calendarName: string, provider: CalendarProvider, taken: string[]): string {
  const name = calendarName.replace(/\s+/g, " ").trim();
  const usable = name && !name.includes("@") && !GENERIC.has(name.toLowerCase());
  const base = usable ? cut(name, MAX_LABEL) : provider;
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const candidate = `${cut(base, MAX_LABEL - String(n).length - 1)} ${n}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** Corta sin partir un emoji por la mitad. */
function cut(text: string, max: number): string {
  let out = "";
  for (const ch of text) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out.trim();
}

/** Mensaje para el usuario según el código de error de la lectura (ver `errorCode`). */
export function icsErrorMessage(code: string | null | undefined): string {
  if (!code) return "";
  if (code === "ics_http_404" || code === "ics_http_403" || code === "ics_http_410") {
    return "El link ya no funciona. Puede que lo hayas desactivado o cambiado en tu calendario: copia el link actual y vuelve a conectarlo.";
  }
  if (code.startsWith("ics_http_")) return "El servidor del calendario respondió con un error. Se volverá a intentar más tarde.";
  if (code === "ics_timeout") return "El calendario tardó demasiado en responder. Se volverá a intentar más tarde.";
  if (code === "ics_parse_error") return "El link no entrega un calendario válido. Revisa que copiaste el link completo.";
  if (code === "ics_too_large" || code === "ics_too_complex") return "El calendario es demasiado grande para leerlo.";
  if (code === "ics_host_not_allowed" || code === "ics_bad_redirect" || code === "ics_too_many_redirects") {
    return "El link redirige a un lugar que no es iCloud, Google ni Outlook.";
  }
  if (code === "ics_bad_secret") return "No se pudo leer el link guardado. Quítalo y vuelve a agregarlo.";
  return "No se pudo leer el calendario. Se volverá a intentar más tarde.";
}
