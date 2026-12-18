// Qué muestra la tarjeta de avisos en Ajustes (ADR 0024, 4b). Puro: recibe lo que detecta el navegador.

export type NotificationsView =
  /** El servidor no tiene las llaves VAPID: no se puede activar nada. */
  | "not_configured"
  /** iPhone sin la app instalada: los avisos solo existen en la app instalada. */
  | "install_first"
  /** Navegador sin avisos push. */
  | "unsupported"
  /** La persona bloqueó los avisos: se activan en los ajustes del teléfono o del navegador. */
  | "denied"
  /** Activados en este dispositivo. */
  | "on"
  /** Se pueden activar. */
  | "off";

export function notificationsView(e: {
  hasKey: boolean;
  ios: boolean;
  standalone: boolean;
  supported: boolean;
  permission: NotificationPermission | "unknown";
  /** Este navegador tiene una suscripción… */
  subscribed: boolean;
  /** …y en el servidor está a tu nombre (en un teléfono compartido puede ser de otra cuenta). */
  mine: boolean;
}): NotificationsView {
  if (!e.hasKey) return "not_configured";
  // En iPhone, Safari (sin instalar) no tiene push: primero instalar.
  if (e.ios && !e.standalone) return "install_first";
  if (!e.supported) return "unsupported";
  if (e.permission === "denied") return "denied";
  return e.subscribed && e.mine && e.permission === "granted" ? "on" : "off";
}
