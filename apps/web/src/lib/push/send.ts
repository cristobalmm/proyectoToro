import "server-only";
// Envío de avisos push con `web-push` (ADR 0024, 4b). Solo en el servidor: usa la llave privada VAPID.
import webpush from "web-push";
import { isPushServiceUrl } from "./subscription";

/** Lo que muestra el aviso (lo lee public/sw.js). */
export interface PushPayload {
  title: string;
  body: string;
  /** Ruta de la app que se abre al tocar el aviso. */
  url?: string;
  /** Un aviso por tipo: uno nuevo reemplaza al anterior del mismo tag. */
  tag?: string;
}

export type SendResult = "ok" | "gone" | "error";

const publicKey = () => process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const privateKey = () => process.env.VAPID_PRIVATE_KEY ?? "";
/** Contacto para los servicios de push (lo exige el estándar): "mailto:tu@correo" o una URL https. */
const subject = () => process.env.VAPID_SUBJECT ?? "";

export function isPushConfigured(): boolean {
  return Boolean(publicKey() && privateKey() && /^(mailto:|https:\/\/)/.test(subject()));
}

/**
 * Manda un aviso a una suscripción. "gone": el servicio dice que ya no existe (404/410), hay que borrarla.
 * Nunca lanza: un aviso que no sale no debe romper nada más.
 */
export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: PushPayload): Promise<SendResult> {
  if (!isPushConfigured()) return "error";
  // Defensa extra: nunca llamar a una dirección que no sea de un servicio de push (la fila se borra).
  if (!isPushServiceUrl(sub.endpoint)) return "gone";
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      {
        vapidDetails: { subject: subject(), publicKey: publicKey(), privateKey: privateKey() },
        // Si el teléfono está apagado, el servicio lo guarda hasta 12 h; después ya no sirve (era para ese día).
        TTL: 12 * 60 * 60,
        timeout: 10_000,
      },
    );
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    // 404/410: la suscripción ya no existe. Un 401/403 (llaves VAPID cambiadas) NO borra: también puede ser un error
    // de configuración nuestro, y borraríamos todas. El cliente se vuelve a suscribir si la llave cambió.
    if (status === 404 || status === 410) return "gone";
    console.error("[push] envío falló", status ?? (e instanceof Error ? e.message : e));
    return "error";
  }
}
