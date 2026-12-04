import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Cifrado de los links .ics (ADR 0003: el link es una llave). AES-256-GCM: además de ocultar,
 * detecta si alguien alteró el texto cifrado. La clave vive SOLO en el servidor (env), nunca en la BD.
 * Formato: "v1.<iv>.<tag>.<texto cifrado>" en base64url (el "v1" permite cambiar de algoritmo después).
 * `aad` (el id del usuario) amarra el secreto a su dueño: copiado a la fila de otro usuario no descifra.
 */
const VERSION = "v1";

function key(): Buffer {
  const raw = process.env.CALENDAR_ENCRYPTION_KEY;
  if (!raw) throw new Error("Falta CALENDAR_ENCRYPTION_KEY");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("CALENDAR_ENCRYPTION_KEY debe ser de 32 bytes en base64");
  return k;
}

export function hasCalendarKey(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(stored: string, aad: string): string {
  const [version, ivText, tagText, ct] = stored.split(".");
  if (version !== VERSION || !ivText || !tagText || !ct) throw new Error("ics_bad_secret");
  const iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url");
  // Exigir largos exactos: Node aceptaría tags truncados (más fáciles de falsificar).
  if (iv.length !== 12 || tag.length !== 16) throw new Error("ics_bad_secret");
  const decipher = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

/**
 * Huella del título para `calendar_events.title_hash` (permite detectar cambios sin guardar el título).
 * HMAC con una clave derivada en el servidor: sin la clave no se puede adivinar "Examen" probando palabras.
 */
let titleKey: { source: string; key: Buffer } | null = null;
export function titleHash(normalizedTitle: string): string {
  const raw = process.env.CALENDAR_ENCRYPTION_KEY ?? "";
  if (titleKey?.source !== raw) titleKey = { source: raw, key: Buffer.from(hkdfSync("sha256", key(), Buffer.alloc(0), "title-hash-v1", 32)) };
  return createHmac("sha256", titleKey.key).update(normalizedTitle).digest("hex");
}
