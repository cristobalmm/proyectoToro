// Validar una suscripción push que manda el navegador (ADR 0024, 4b). Puro.
// El servidor va a mandar peticiones a `endpoint`: solo se aceptan los servicios de push conocidos (si no, alguien
// podría usar el servidor para llamar a cualquier dirección).

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Servicios de push de los navegadores: Chrome/Android, Firefox, Safari/iOS y Edge (Windows). */
const EXACT_HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]);
const HOST_SUFFIXES = [".notify.windows.com", ".push.apple.com"];

export function isPushServiceUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const host = u.hostname.toLowerCase();
  return EXACT_HOSTS.has(host) || HOST_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** Lo que devuelve `PushSubscription.toJSON()` en el navegador → los tres datos que se guardan, o null si no sirve. */
export function parseSubscription(raw: unknown): PushSubscriptionInput | null {
  if (!raw || typeof raw !== "object") return null;
  const { endpoint, keys } = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== "string" || endpoint.length > 1024 || !isPushServiceUrl(endpoint)) return null;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  // p256dh: clave pública de 65 bytes (~87 caracteres); auth: secreto de 16 bytes (~22).
  if (typeof p256dh !== "string" || !B64URL.test(p256dh) || p256dh.length < 80 || p256dh.length > 100) return null;
  if (typeof auth !== "string" || !B64URL.test(auth) || auth.length < 16 || auth.length > 32) return null;
  return { endpoint, p256dh, auth };
}

/** La clave pública VAPID (base64url) como bytes, para `pushManager.subscribe`. */
export function vapidKeyToBytes(key: string): Uint8Array<ArrayBuffer> {
  const b64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  // Respaldado por un ArrayBuffer propio: es lo que acepta `applicationServerKey`.
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** ¿La suscripción del navegador se creó con esta llave pública? Si cambió, hay que volver a suscribirse. */
export function sameKey(current: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!current) return false;
  const a = new Uint8Array(current);
  return a.length === expected.length && a.every((b, i) => b === expected[i]);
}
