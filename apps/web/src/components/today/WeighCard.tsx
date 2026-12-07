"use client";

import type { WeighReminder } from "@coach/core";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { snoozeWeighReminder } from "@/app/configuracion/cuerpo/actions";

/**
 * Recordatorio de pesaje cada 4 semanas (fase 3a-5).
 * "Ahora no" la oculta aquí mismo y deja un aviso con el foco, para que el lector de pantalla
 * no quede perdido; la cookie la mantiene oculta 7 días en las próximas cargas.
 */
export function WeighCard({ reminder }: { reminder: Extract<WeighReminder, { due: true }> }) {
  const [snoozed, setSnoozed] = useState(false);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (snoozed) doneRef.current?.focus();
  }, [snoozed]);

  if (snoozed) {
    return (
      <p ref={doneRef} tabIndex={-1} role="status" className="mx-6 mt-4 text-[14px] leading-[1.45] text-muted outline-none">
        Listo: te lo recordamos en 7 días.
      </p>
    );
  }

  const text =
    reminder.reason === "first"
      ? "Con tu peso, la app podrá estimar la energía que gastas en cada sesión. Es opcional."
      : `Pasaron ${reminder.daysSince} días desde tu último registro.`;

  return (
    <section aria-labelledby="weigh-title" className="mx-6 mt-4 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
      <h2 id="weigh-title" className="text-base font-semibold">
        {reminder.reason === "first" ? "¿Registras tu peso?" : "Toca pesarte"}
      </h2>
      <p className="mt-1 text-[14px] leading-[1.45] text-muted">{text}</p>
      <div className="mt-3 flex items-center gap-2">
        <Link
          href="/configuracion/cuerpo"
          className="inline-flex h-11 items-center rounded-xl bg-btn px-4 text-sm font-semibold text-btn-text"
        >
          Registrar peso
        </Link>
        <button
          type="button"
          aria-disabled={pending}
          onClick={() =>
            !pending &&
            startTransition(async () => {
              try {
                await snoozeWeighReminder();
                setSnoozed(true);
              } catch {
                setError(true);
              }
            })
          }
          className="h-11 px-3 text-sm font-semibold underline-offset-4 hover:underline aria-disabled:opacity-60"
        >
          Ahora no
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[12px]">
          No se pudo posponer. Inténtalo de nuevo.
        </p>
      ) : (
        <p className="mt-1 text-[12px] text-muted">&quot;Ahora no&quot; la oculta por 7 días. Puedes apagarla en Ajustes.</p>
      )}
    </section>
  );
}
