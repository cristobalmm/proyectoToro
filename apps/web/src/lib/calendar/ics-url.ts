export type CalendarProvider = "iCloud" | "Google" | "Outlook";

/**
 * Solo se aceptan links de calendarios publicados de iCloud, Google y Outlook.
 * Así el servidor nunca descarga una URL arbitraria (protección contra SSRF: que alguien use
 * nuestro servidor para llegar a direcciones internas).
 */
const ALLOWED: { test: (url: URL) => boolean; provider: CalendarProvider }[] = [
  { test: (u) => /^p\d{1,3}-caldav\.icloud\.com$/.test(u.hostname), provider: "iCloud" },
  // En Google, solo la dirección secreta (…/private-…/basic.ics). La pública falla si el calendario no es público.
  { test: (u) => u.hostname === "calendar.google.com" && /^\/calendar\/ical\/[^/]+\/private-[^/]+\/[^/]+\.ics$/.test(u.pathname), provider: "Google" },
  { test: (u) => ["outlook.office365.com", "outlook.office.com", "outlook.live.com"].includes(u.hostname), provider: "Outlook" },
];

/** Links que la gente copia por error: se dice cuál es el correcto en vez de un rechazo genérico. */
const LOOKALIKES: { test: (host: string) => boolean; reason: string }[] = [
  {
    test: (h) => h === "calendar.google.com" || h === "calendar.app.google" || h === "www.google.com",
    reason: "Ese no es el link que sirve. En Google Calendar, copia el que dice “Dirección secreta en formato iCal”, no la pública.",
  },
  {
    test: (h) => h === "icloud.com" || h.endsWith(".icloud.com"),
    reason: "Ese link de iCloud no es el del calendario público. Activa “Calendario público” y copia el enlace que aparece ahí: empieza con webcal://.",
  },
];

export type IcsUrlResult = { ok: true; url: string; provider: CalendarProvider } | { ok: false; reason: string };

export function normalizeIcsUrl(raw: string): IcsUrlResult {
  const text = raw.trim().replace(/^webcals?:\/\//i, "https://");
  if (!text) return { ok: false, reason: "Pega aquí el link de tu calendario." };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, reason: "Eso no parece un link. Vuelve a copiarlo completo." };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "El link debe empezar con webcal:// o https://." };
  if (url.username || url.password || url.port) return { ok: false, reason: "Ese link no es de un calendario publicado." };
  const match = ALLOWED.find((a) => a.test(url));
  if (!match) {
    const known = LOOKALIKES.find((l) => l.test(url.hostname));
    return { ok: false, reason: known?.reason ?? "Por ahora solo se aceptan calendarios de iCloud, Google u Outlook." };
  }
  // Outlook entrega dos links casi iguales, uno para ver (.html) y otro para leer (.ics): sirve cualquiera.
  if (match.provider === "Outlook") url.pathname = url.pathname.replace(/\/calendar\.html$/i, "/calendar.ics");
  url.hash = "";
  return { ok: true, url: url.toString(), provider: match.provider };
}

/** Para seguir redirecciones: cada salto debe seguir siendo un host permitido. */
export function isAllowedIcsHost(urlText: string): boolean {
  return normalizeIcsUrl(urlText).ok;
}
