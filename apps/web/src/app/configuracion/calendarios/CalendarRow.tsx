"use client";

import type { CalendarKind } from "@coach/core";
import { useActionState, useEffect, useRef, useState } from "react";
import type { CalendarStatus } from "@/lib/calendar/status";
import { changeKind, removeCalendar, type RowState } from "./actions";
import { KindOptions, kindHelp } from "./KindSelect";
import { orSaveFailure } from "@/lib/save-failure";
import { submitKeeping } from "@/lib/submit-keeping";

export type CalendarRowData = { id: number; label: string; kind: CalendarKind; status: CalendarStatus };

const DOT = { ok: "bg-done", pending: "bg-line", error: "bg-buoy" } as const;

const failed = (error: string): RowState => ({ error, at: Date.now() });
const changeKindOrFail = orSaveFailure(changeKind, failed);
const removeCalendarOrFail = orSaveFailure(removeCalendar, failed);

export function CalendarRow({ row, disabled }: { row: CalendarRowData; disabled: boolean }) {
  const [kindState, kindAction, kindPending] = useActionState<RowState, FormData>(changeKindOrFail, {});
  const [removeState, removeAction, removing] = useActionState<RowState, FormData>(removeCalendarOrFail, {});
  const [kind, setKind] = useState(row.kind);
  const [confirming, setConfirming] = useState(false);
  const askRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const ids = { select: `kind-${row.id}`, help: `kind-help-${row.id}`, warn: `remove-warn-${row.id}` };

  // Si no se pudo guardar, el selector vuelve a mostrar el tipo real.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- patrón anterior a Next 16 (ADR 0033)
    if (kindState.error) setKind(row.kind);
  }, [kindState, row.kind]);

  // El foco sigue al usuario: al pedir confirmación va al botón de confirmar; al cancelar, vuelve.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const changed = kind !== row.kind;

  return (
    <li className="rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
      <div className="flex items-start gap-3">
        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${DOT[row.status.tone]}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">{row.label}</p>
          <p className={`text-[13px] leading-[1.4] ${row.status.tone === "error" ? "text-ink" : "text-muted"}`}>
            {row.status.text}
          </p>
        </div>
      </div>

      {/* Se guarda con un botón (no al cambiar el selector): con teclado, cada flecha no dispara un guardado. */}
      <form action={kindAction} onSubmit={submitKeeping(kindAction, kindPending)} className="mt-3">
        <input type="hidden" name="id" value={row.id} />
        <label htmlFor={ids.select} className="text-[13px] font-semibold">
          Tipo
        </label>
        <div className="mt-1 flex gap-2">
          <select
            id={ids.select}
            name="kind"
            value={kind}
            disabled={disabled}
            onChange={(e) => setKind(e.target.value as CalendarKind)}
            aria-describedby={ids.help}
            className="h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-line bg-white px-3 text-base"
          >
            <KindOptions />
          </select>
          {changed && (
            <button
              type="submit"
              aria-disabled={kindPending}
              onClick={(e) => kindPending && e.preventDefault()}
              className="h-11 shrink-0 rounded-xl bg-btn px-4 text-sm font-semibold text-btn-text aria-disabled:opacity-60"
            >
              {kindPending ? "Guardando…" : "Guardar tipo"}
            </button>
          )}
        </div>
        <p id={ids.help} className="mt-1 text-[13px] text-muted">
          {kindHelp(kind)}
        </p>
        <p className="text-[13px]" role="status">
          {kindState.error ?? (!changed ? kindState.notice : "") ?? ""}
        </p>
      </form>

      <form action={removeAction} className="mt-1">
        <input type="hidden" name="id" value={row.id} />
        {confirming && (
          <p id={ids.warn} className="text-[13px] text-muted">
            Se borran sus eventos y tu plan se rehace sin ellos.
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          {removeState.error && (
            <p className="mr-auto text-[13px]" role="alert">
              {removeState.error}
            </p>
          )}
          {confirming ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  requestAnimationFrame(() => askRef.current?.focus());
                }}
                className="h-11 px-2 text-sm text-muted"
              >
                Cancelar
              </button>
              <button
                ref={confirmRef}
                type="submit"
                aria-describedby={ids.warn}
                aria-disabled={removing}
                onClick={(e) => removing && e.preventDefault()}
                className="h-11 rounded-xl bg-buoy px-4 text-sm font-semibold text-white aria-disabled:opacity-60"
              >
                {removing ? "Quitando…" : `Quitar ${row.label}`}
              </button>
            </>
          ) : (
            <button
              ref={askRef}
              type="button"
              disabled={disabled}
              aria-label={`Quitar ${row.label}`}
              onClick={() => setConfirming(true)}
              className="h-11 px-2 text-sm text-muted underline-offset-4 hover:underline"
            >
              Quitar
            </button>
          )}
        </div>
      </form>
    </li>
  );
}
