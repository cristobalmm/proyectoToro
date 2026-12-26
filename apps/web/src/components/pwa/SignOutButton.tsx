"use client";

import { useRef, useState } from "react";
import { deletePushSubscription } from "@/app/actions/push";
import { signOut } from "@/app/auth/actions";
import { COACH_STORE } from "@/lib/coach/cards";

/**
 * "Cerrar sesión" que primero quita los avisos de este dispositivo (ADR 0024): si no, en un teléfono compartido los
 * avisos de esta cuenta le seguirían llegando a quien entre después. Si algo falla, igual cierra la sesión.
 */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const leave = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
      const sub = reg && "pushManager" in reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await deletePushSubscription(sub.endpoint).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
      }
    } catch {
      // Sin avisos que quitar o sin soporte: se cierra la sesión igual.
    }
    try {
      // La conversación con el Coach queda en la pestaña: quien entre después no debe verla.
      sessionStorage.removeItem(COACH_STORE);
    } catch {}
    try {
      await signOut(); // redirige a /login
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={leave}
      disabled={busy}
      className="h-11 text-sm text-muted underline-offset-4 hover:underline disabled:opacity-60"
    >
      {busy ? "Cerrando…" : "Cerrar sesión"}
    </button>
  );
}
