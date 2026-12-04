/**
 * Solo se aceptan links de calendarios publicados de iCloud y Outlook.
 * Así el servidor nunca descarga una URL arbitraria (protección contra SSRF: que alguien use
 * nuestro servidor para llegar a direcciones internas).
 */
const ALLOWED: { test: (host: string) => boolean; provider: "iCloud" | "Outlook" }[] = [
  { test: (h) => /^p\d{1,3}-caldav\.icloud\.com$/.test(h), provider: "iCloud" },
  { test: (h) => ["outlook.office365.com", "outlook.office.com", "outlook.live.com"].includes(h), provider: "Outlook" },
];

export type IcsUrlResult = { ok: true; url: string; provider: "iCloud" | "Outlook" } | { ok: false; reason: string };

export function normalizeIcsUrl(raw: string): IcsUrlResult {
  const text = raw.trim().replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, reason: "Eso no parece un link." };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "El link debe empezar con webcal:// o https://." };
  if (url.username || url.password || url.port) return { ok: false, reason: "Ese link no es de un calendario publicado." };
  const match = ALLOWED.find((a) => a.test(url.hostname.toLowerCase()));
  if (!match) return { ok: false, reason: "Por ahora solo se aceptan calendarios publicados de iCloud u Outlook." };
  url.hash = "";
  return { ok: true, url: url.toString(), provider: match.provider };
}

/** Para seguir redirecciones: cada salto debe seguir siendo un host permitido. */
export function isAllowedIcsHost(urlText: string): boolean {
  return normalizeIcsUrl(urlText).ok;
}
