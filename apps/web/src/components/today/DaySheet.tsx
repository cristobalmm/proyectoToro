"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { saveDayAdjustment, type DayAdjustState } from "@/app/actions/day-adjust";
import { CHOICES, FACILITIES, FACILITY_LABEL, type DayAdjustment, type DayChoice, type Facility } from "@/lib/plan/day-adjust";
import { loggedSummary } from "@/lib/plan/log-input";
import type { CardView } from "@/lib/plan/post-session-text";
import { saveFailure } from "@/lib/save-failure";
import type { SessionView } from "@/lib/plan/today-model";
import { submitKeeping } from "@/lib/submit-keeping";

export type SheetDay = {
  date: string;
  title: string;
  adjustment?: DayAdjustment;
  /** Se puede ofrecer "también el día anterior" (la víspera no es un día pasado). */
  canIncludePrevDay: boolean;
  /** Si el día ya tiene "Carga normal" por la evaluación de otro día, el nombre de ese día. */
  derivedFromLabel?: string;
  /** Se puede ajustar (hoy en adelante). Los días pasados solo muestran sus sesiones para corregirlas. */
  editable: boolean;
  /** El día ya pasó. */
  past: boolean;
  sessions: SessionView[];
};

const INTENSITY_LABEL = { easy: "suave", moderate: "moderada", hard: "exigente" } as const;
const STATUS_LABEL = { pending: "pendiente", done: "hecha", skipped: "no hecha", moved: "movida" } as const;

/**
 * Hoja para ajustar un día (ADR 0014). Usa <dialog> nativo: atrapa el foco, se cierra con Escape
 * y devuelve el foco al día tocado. No es una alerta del navegador.
 * Se monta de nuevo por cada día (key en el padre): su estado nunca arrastra el de otro día.
 */
export function DaySheet({
  day,
  preview,
  onClose,
  onEditSession,
  onAddSession,
  onShowCard,
  cards,
}: {
  day: SheetDay;
  preview: boolean;
  onClose: () => void;
  /** Abre la hoja de una sesión (editar, quitar). */
  onEditSession?: (id: string) => void;
  /** Abre la hoja para agregar una sesión ese día. */
  onAddSession?: (date: string) => void;
  /** Abre la tarjeta de una sesión hecha (fase 3a-6). */
  onShowCard?: (id: string) => void;
  /** Sesiones que tienen tarjeta. */
  cards?: Record<string, CardView>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Igual que LogSheet: si la acción falla (sin conexión o un deploy nuevo), se dice en la hoja en vez de romper Hoy.
  const [state, action, pending] = useActionState<DayAdjustState, FormData>(async (prev, fd) => {
    try {
      return await saveDayAdjustment(prev, fd);
    } catch (e) {
      return { error: saveFailure(e).message, at: Date.now() };
    }
  }, {});
  const [choice, setChoice] = useState<DayChoice>(day.adjustment?.choice ?? "none");
  const [facilities, setFacilities] = useState<Facility[]>(day.adjustment?.facilities ?? []);
  // La víspera parte marcada, salvo que el ajuste guardado ya sea "Carga normal" sin ella.
  const [prevDay, setPrevDay] = useState(day.adjustment?.choice === "light" ? day.adjustment.includePrevDay : true);

  // El ajuste casi nunca hace falta (UX-2): parte plegado para ver primero tus sesiones, salvo que ese día ya tenga uno.
  const [adjusting, setAdjusting] = useState((day.adjustment?.choice ?? "none") !== "none" || Boolean(day.derivedFromLabel));
  const adjustTitle = useRef<HTMLHeadingElement>(null);
  const openAdjust = () => {
    // El botón desaparece: el foco (y la vista) pasan al título de lo que se abrió.
    flushSync(() => setAdjusting(true));
    adjustTitle.current?.focus({ preventScroll: true });
    adjustTitle.current?.scrollIntoView({ block: "start" });
  };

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
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="mx-auto max-h-[90dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="day-sheet-title" className="font-display text-[30px] font-extrabold leading-none">
          {day.title}
        </h2>

        <section aria-labelledby="day-sessions-title" className="mt-4">
          <h3 id="day-sessions-title" className="text-sm font-semibold text-muted">
            {day.past ? "Lo de ese día (puedes corregirlo)" : "Sesiones"}
          </h3>
          {day.sessions.length === 0 ? (
            <p className="mt-1 text-sm">{day.past ? "No había sesiones." : "Sin sesiones: es día de descanso."}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {day.sessions.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onEditSession?.(s.id)}
                    // Mientras se guarda el ajuste del día no se puede salir de la hoja: así siempre ves el resultado.
                    disabled={pending || !onEditSession}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-line bg-white px-3 py-2 text-left disabled:opacity-60"
                  >
                    <span>
                      <span className="block font-semibold">{s.title}</span>
                      {s.planBLine && <span className="block text-[13px] text-muted">{s.planBLine}</span>}
                      <span className="block text-[13px] text-muted">
                        {INTENSITY_LABEL[s.intensity]} · {STATUS_LABEL[s.status]}
                        {s.editedByUser ? " · editada por ti" : ""}
                      </span>
                      {s.slot && <span className="block text-[13px] text-muted">{s.slot}</span>}
                      {s.status === "done" && s.logged && (
                        <span className="block text-[13px] text-muted">Registrado: {loggedSummary({ ...s.logged, sportId: s.doneSportId })}</span>
                      )}
                    </span>
                    <span className="text-sm font-semibold" aria-hidden="true">
                      Editar
                    </span>
                    <span className="sr-only">: editar</span>
                  </button>
                  {s.status === "done" && Boolean(cards?.[s.id]) && onShowCard && (
                    <button
                      type="button"
                      onClick={() => onShowCard(s.id)}
                      disabled={pending}
                      aria-haspopup="dialog"
                      className="mt-1 h-11 w-full rounded-[14px] text-left text-sm font-semibold underline underline-offset-2 disabled:opacity-60"
                    >
                      Ver resumen: {s.title.toLocaleLowerCase("es-CL")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {onAddSession && (
            <button
              type="button"
              onClick={() => onAddSession(day.date)}
              disabled={pending}
              className="mt-2 h-11 w-full rounded-[14px] border-[1.5px] border-dashed border-ink text-sm font-semibold disabled:opacity-60"
            >
              {day.past ? "Registrar una sesión que hice" : "Agregar sesión"}
            </button>
          )}
        </section>

        {!day.editable || !adjusting ? (
          <>
            {day.editable && (
              <button
                type="button"
                onClick={openAdjust}
                className="mt-5 flex min-h-12 w-full items-center justify-between gap-3 border-t border-line pt-4 text-left"
              >
                <span>
                  <span className="block font-semibold">Ajustar este día</span>
                  <span className="block text-[13px] text-muted">Si estás fuera, no puedes entrenar o tienes otra carga.</span>
                </span>
                <span aria-hidden="true" className="text-xl">
                  ›
                </span>
              </button>
            )}
            <button type="button" onClick={close} className="mt-5 h-[52px] w-full rounded-2xl border-[1.5px] border-line font-semibold">
              Cerrar
            </button>
          </>
        ) : (
      <form action={action} onSubmit={submitKeeping(action, pending)} aria-busy={pending} className="mt-5 border-t border-line pt-4">
        <h3 ref={adjustTitle} tabIndex={-1} className="text-sm font-semibold text-muted outline-none">
          Ajuste del día
        </h3>
        <p id="day-sheet-desc" className="mt-1 text-sm text-muted">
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
                    {FACILITIES.map((f) => (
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
        )}
      </div>
    </dialog>
  );
}
