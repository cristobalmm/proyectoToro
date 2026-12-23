"use client";

import type { ProgressionSuggestion } from "@coach/core";
import { useEffect, useState, useTransition } from "react";
import { applyProgression } from "@/app/actions/progression";
import type { ProgressionView } from "@/lib/plan/progression-text";

/**
 * Sugerencia de progresión (ADR 0021, P4b). "Ahora no" la oculta hasta la semana siguiente solo en este navegador
 * (decisión del dueño: no se guarda en el servidor). Si el navegador no deja guardar, se oculta mientras esté abierta.
 */
export function ProgressionCard({ suggestion, view, weekStart }: { suggestion: ProgressionSuggestion; view: ProgressionView; weekStart: string }) {
  const storageKey = `progresion-ahora-no-${weekStart}-${view.key}`;
  const [hidden, setHidden] = useState(true); // hasta leer el navegador: así no parpadea si ya la descartaste
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { replanned: boolean }>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    try {
      // Las claves de "Ahora no" de semanas anteriores ya no sirven: se borran.
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const k = window.localStorage.key(i);
        if (k?.startsWith("progresion-ahora-no-") && !k.startsWith(`progresion-ahora-no-${weekStart}-`)) window.localStorage.removeItem(k);
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect -- "Ahora no" vive en el navegador
      setHidden(window.localStorage.getItem(storageKey) === "1");
    } catch {
      setHidden(false);
    }
  }, [storageKey, weekStart]);

  if (hidden) return null;
  if (done) {
    return (
      <p role="status" className="mx-6 mt-4 rounded-[18px] border-[1.5px] border-line bg-white px-4 py-3 text-sm">
        {done.replanned ? "Listo: tu semana se rearmó con el cambio." : "Listo: guardamos el cambio; se verá en tu próximo plan."}
      </p>
    );
  }

  const dismiss = () => {
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      // Sin almacenamiento: se oculta solo mientras la página esté abierta.
    }
    setHidden(true);
  };

  return (
    <section aria-labelledby="progression-title" className="mx-6 mt-4 rounded-[18px] border-[1.5px] border-ink bg-white px-4 py-3.5">
      <h2 id="progression-title" className="font-semibold">
        {view.title}
      </h2>
      <p className="mt-1 text-sm leading-[1.45] text-muted">{view.body}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2.5">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await applyProgression(suggestion);
              if ("error" in r) setError(r.error);
              else setDone({ replanned: r.replanned });
            })
          }
          className="min-h-11 rounded-full bg-btn px-4 text-sm font-semibold text-btn-text disabled:opacity-60"
        >
          {pending ? "Guardando…" : view.accept}
        </button>
        <button type="button" disabled={pending} onClick={dismiss} className="min-h-11 rounded-full border-[1.5px] border-line px-4 text-sm font-semibold">
          Ahora no
        </button>
      </div>
    </section>
  );
}
