"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Pantalla de error de la app (reemplaza la página genérica de Next.js). Si la causa es que la app se actualizó
 * mientras estaba abierta (o falta un archivo de la versión anterior), lo dice; si no, un texto neutro.
 * En ambos casos, recargar es lo que sirve, y lo ya guardado no se pierde.
 */
export default function AppError({ error }: { error: Error & { digest?: string } }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    console.error("[app] error", error.digest ?? "", error.message);
    // El foco al título: un role="alert" presente desde el inicio no siempre se anuncia.
    title.current?.focus();
  }, [error]);
  const chunkMissing = error.name === "ChunkLoadError";
  const newVersion = chunkMissing || unstable_isUnrecognizedActionError(error);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col justify-center bg-page px-6 text-ink">
      <h1 ref={title} tabIndex={-1} className="font-display text-[34px] font-extrabold leading-none outline-none">
        {newVersion ? "Hay una versión nueva" : "Algo falló"}
      </h1>
      <p className="mt-3 text-[15px] leading-[1.45]">
        {newVersion
          ? "La app se actualizó mientras la tenías abierta. Recarga para usar la versión nueva: lo que ya guardaste sigue ahí."
          : "Algo falló al mostrar esta pantalla. Recarga para intentarlo de nuevo: lo que ya guardaste sigue ahí."}
      </p>
      {error.digest && <p className="mt-2 text-xs text-muted">Código del error: {error.digest}</p>}
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-6 h-[52px] rounded-2xl bg-btn font-semibold text-btn-text"
      >
        Recargar
      </button>
    </main>
  );
}
