"use client";

import { useEffect } from "react";
import { captureInstallPrompt } from "@/lib/pwa/install-prompt";

/** Registra el service worker (solo avisos; ADR 0024). Si el navegador no lo soporta, no pasa nada. */
export function ServiceWorker() {
  useEffect(() => {
    // Apenas carga la app: el aviso de instalación de Chrome llega una sola vez.
    captureInstallPrompt();
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Sin service worker la app funciona igual; solo no habrá avisos.
    });
  }, []);
  return null;
}
