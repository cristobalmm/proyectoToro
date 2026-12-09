"use client";

import { useEffect, useState } from "react";

const CURRENT = process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev";

/**
 * Aviso de versión nueva. Cuando la app vuelve a primer plano (o recupera conexión), compara su versión con la
 * publicada; si cambió, ofrece recargar ANTES de que intentes guardar con la versión vieja (eso fallaría: el
 * servidor nuevo no reconoce las acciones de la anterior). No recarga sola: podrías estar escribiendo algo.
 */
export function UpdatePrompt() {
  const [outdated, setOutdated] = useState(false);

  useEffect(() => {
    if (CURRENT === "dev") return;
    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { version } = (await r.json()) as { version?: string };
        if (version && version !== "dev" && version !== CURRENT) setOutdated(true);
      } catch {
        // Sin conexión o error: se vuelve a revisar la próxima vez.
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, []);

  if (!outdated) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[max(12px,env(safe-area-inset-top))]">
      <div className="flex max-w-[430px] items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
        <span>Hay una versión nueva de la app.</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="h-11 shrink-0 rounded-xl bg-white px-4 font-semibold text-ink"
        >
          Recargar
        </button>
      </div>
    </div>
  );
}
