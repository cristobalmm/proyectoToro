import { COACH_STORE } from "@/lib/coach/cards";

/** La suscripción a avisos de este dispositivo, si hay. Nunca lanza error. */
export async function devicePushSubscription(): Promise<PushSubscription | null> {
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
    return reg && "pushManager" in reg ? await reg.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

/** La conversación con el Coach queda en la pestaña: quien entre después no debe verla. */
export function forgetCoachChat() {
  try {
    sessionStorage.removeItem(COACH_STORE);
  } catch {}
}

/** Borradores, conversación y preferencias guardadas en este navegador. */
export function forgetStorage() {
  for (const storage of [() => sessionStorage, () => localStorage]) {
    try {
      storage().clear();
    } catch {}
  }
}

/** Después de borrar la cuenta: nada de esa persona queda en este navegador. Los avisos tienen 3 s: no pueden trabar la salida. */
export async function forgetEverything() {
  forgetStorage();
  const dropPush = devicePushSubscription().then((sub) => sub?.unsubscribe().catch(() => undefined));
  await Promise.race([dropPush, new Promise((done) => setTimeout(done, 3000))]);
}
