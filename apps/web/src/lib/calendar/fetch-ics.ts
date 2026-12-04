import "server-only";
import { isAllowedIcsHost } from "./ics-url";

/** Tiempo máximo para TODA la descarga (con redirecciones incluidas). */
const TIMEOUT_MS = 5000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/**
 * Descarga un .ics de forma defensiva: solo hosts permitidos (también en cada redirección),
 * con tiempo máximo y tamaño máximo. Nunca registra la URL (es un secreto).
 */
export async function fetchIcs(url: string): Promise<string> {
  let current = url;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowedIcsHost(current)) throw new Error("ics_host_not_allowed");
    const res = await fetch(current, {
      redirect: "manual",
      signal,
      headers: { accept: "text/calendar" },
      cache: "no-store",
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new Error("ics_bad_redirect");
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`ics_http_${res.status}`);
    return await readLimited(res);
    // (si se agota el tiempo, fetch o la lectura lanzan TimeoutError → código "ics_timeout")
  }
  throw new Error("ics_too_many_redirects");
}

async function readLimited(res: Response): Promise<string> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) throw new Error("ics_too_large");
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("ics_too_large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
