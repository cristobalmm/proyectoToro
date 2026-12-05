"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveDayAdjustment, type DayAdjustState } from "@/app/actions/day-adjust";
import { CHOICES, FACILITY_LABEL, type DayAdjustment, type DayChoice, type Facility } from "@/lib/plan/day-adjust";

export type SheetDay = {
  date: string;
  title: string;
  adjustment?: DayAdjustment;
  /** Se puede ofrecer "también el día anterior" (la víspera no es un día pasado). */
  canIncludePrevDay: boolean;
  /** Si el día ya tiene "Carga normal" por la evaluación de otro día, el nombre de ese día. */
  derivedFromLabel?: string;
};

/**
 * Hoja para ajustar un día (ADR 0014). Usa <dialog> nativo: atrapa el foco, se cierra con Escape
 * y devuelve el foco al día tocado. No es una alerta del navegador.
 * Se monta de nuevo por cada día (key en el padre): su estado nunca arrastra el de otro día.
 */
export function DaySheet({ day, preview, onClose }: { day: SheetDay; preview: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<DayAdjustState, FormData>(saveDayAdjustment, {});
  const [choice, setChoice] = useState<DayChoice>(day.adjustment?.choice ?? "none");
  const [facilities, setFacilities] = useState<Facility[]>(day.adjustment?.facilities ?? []);
  // La víspera parte marcada, salvo que el ajuste guardado ya sea "Carga normal" sin ella.
  const [prevDay, setPrevDay] = useState(day.adjustment?.choice === "light" ? day.adjustment.includePrevDay : true);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  // Guardado con éxito: se cierra.
  useEffect(() => {
    if (state.ok) onClose();
  }, [state, onClose]);

  // Mientras se guarda no se puede cerrar: así siempre se ve el resultado.
  const close = () => {
    if (!pending) onClose();
  };
  const toggle = (f: Facility) => setFacilities((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === ref.current && close()}
      // Si el navegador cierra el diálogo por su cuenta (p. ej. un segundo Escape), la app se entera.
      onClose={onClose}
      aria-labelledby="day-sheet-title"
      aria-describedby="day-sheet-desc"
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <form
        action={action}
        aria-busy={pending}
        className="mx-auto max-w-[430px] rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="day-sheet-title" className="font-display text-[30px] font-extrabold leading-none">
          {day.title}
        </h2>
        <p id="day-sheet-desc" className="mt-1.5 text-sm text-muted">
          Tu ajuste manda sobre lo que diga el calendario.
          {day.derivedFromLabel && ` Este día ya tiene “Carga normal” por tu ajuste del ${day.derivedFromLabel}; lo que elijas aquí manda.`}
        </p>
        <input type="hidden" name="date" value={day.date} />

        <fieldset className="mt-4" disabled={pending}>
          <legend className="sr-only">Ajuste del día</legend>
          <div className="flex flex-col gap-2">
            {CHOICES.map((c) => (
              <div
                key={c.value}
                className={`rounded-[16px] border-[1.5px] p-3 ${choice === c.value ? "border-ink bg-white" : "border-line bg-white/60"}`}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name="choice"
                    value={c.value}
                    checked={choice === c.value}
                    onChange={() => setChoice(c.value)}
                    aria-describedby={`help-${c.value}`}
                    className="mt-1 size-4 accent-[var(--ink)]"
                  />
                  <span className="flex-1">
                    <span className="block font-semibold">{c.label}</span>
                    <span id={`help-${c.value}`} className="block text-[13px] text-muted">
                      {c.help}
                    </span>
                  </span>
                </label>
                {/* Opciones extra, fuera de la etiqueta del radio: cada control con su propio nombre. */}
                {c.value === "away" && choice === "away" && (
                  <div className="mt-2 flex flex-wrap gap-2 pl-7">
                    {(["pool", "court"] as Facility[]).map((f) => (
                      <label key={f} className="inline-flex h-11 items-center gap-2 rounded-xl border-[1.5px] border-line px-3 text-sm">
                        <input
                          type="checkbox"
                          name="facility"
                          value={f}
                          checked={facilities.includes(f)}
                          onChange={() => toggle(f)}
                          className="size-4 accent-[var(--ink)]"
                        />
                        {FACILITY_LABEL[f]}
                      </label>
                    ))}
                  </div>
                )}
                {c.value === "light" && choice === "light" && day.canIncludePrevDay && (
                  <label className="mt-2 flex min-h-11 items-center gap-2 pl-7 text-sm">
                    <input
                      type="checkbox"
                      name="prevDay"
                      checked={prevDay}
                      onChange={(e) => setPrevDay(e.target.checked)}
                      className="size-4 accent-[var(--ink)]"
                    />
                    También el día anterior (la víspera de la evaluación)
                  </label>
                )}
              </div>
            ))}
          </div>
        </fieldset>

        <p className="mt-3 min-h-5 text-sm" aria-live="polite">
          {pending ? "Rehaciendo tu plan…" : state.error ? <span className="text-buoy">{state.error}</span> : ""}
        </p>
        <div className="mt-2 flex gap-2.5">
          <button
            type="button"
            onClick={close}
            aria-disabled={pending}
            className="h-[52px] flex-1 rounded-2xl border-[1.5px] border-line font-semibold aria-disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={preview}
            aria-disabled={pending}
            onClick={(e) => pending && e.preventDefault()}
            className="h-[52px] flex-[2] rounded-2xl bg-btn font-semibold text-btn-text disabled:opacity-60 aria-disabled:opacity-60"
          >
            {pending ? "Guardando…" : "Guardar"}
          </button>
        </div>
        {preview && <p className="mt-2 text-center text-xs text-muted">Vista previa: no se guarda.</p>}
      </form>
    </dialog>
  );
}
