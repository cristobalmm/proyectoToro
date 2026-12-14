"use client";

import { GYM_LIMITS } from "@coach/core";
import { copyDraft, emptyDraft, type GymDraft, type GymDraftErrors } from "@/lib/plan/gym-input";

type Props = {
  drafts: GymDraft[];
  onChange: (drafts: GymDraft[]) => void;
  /** Un lugar por fila (null si está bien). */
  errors?: (GymDraftErrors | null)[];
  formError?: string;
  /** Tus ejercicios primero y después la lista común (core: exerciseSuggestions). */
  suggestions: string[];
};

/**
 * Ejercicios de una sesión de gimnasio (ADR 0019, paso 5): una fila por ejercicio, opcional.
 * kg vacío = peso corporal. Para pirámides, "Repetir fila" copia la última y cambias el peso.
 */
export function GymRowsEditor({ drafts, onChange, errors = [], formError, suggestions }: Props) {
  const full = drafts.length >= GYM_LIMITS.MAX_ROWS;
  const set = (i: number, patch: Partial<GymDraft>) => onChange(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  // Después de agregar, el foco va a la fila nueva (se espera al render): al nombre, o al kg si repites la fila.
  const focusRow = (i: number, field: keyof GymDraftErrors = "exercise") =>
    requestAnimationFrame(() => document.getElementById(`gym-${i}-${field}`)?.focus());
  const small = "mt-1 h-12 w-full rounded-xl border-[1.5px] bg-white px-3 text-lg";

  return (
    <fieldset>
      <legend className="text-[13px] font-semibold">
        Ejercicios <span className="font-normal text-muted">opcional</span>
      </legend>
      <p id="gym-help" className="mt-0.5 text-[13px] text-muted">
        Una fila por ejercicio. Deja kg vacío si es con tu peso corporal.
      </p>
      {suggestions.length > 0 && (
        <datalist id="gym-exercise-list">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}

      <ol className="mt-2 flex flex-col gap-2.5">
        {drafts.map((d, i) => {
          const e = errors[i] ?? {};
          const id = (f: string) => `gym-${i}-${f}`;
          const n = i + 1;
          return (
            <li key={d.key ?? i} className="rounded-[16px] border-[1.5px] border-line bg-white p-3">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor={id("exercise")} className="text-[13px] font-semibold">
                    Ejercicio {n}
                  </label>
                  <input
                    id={id("exercise")}
                    list={suggestions.length > 0 ? "gym-exercise-list" : undefined}
                    autoComplete="off"
                    autoCapitalize="sentences"
                    enterKeyHint="next"
                    placeholder="Ej. Press de banca"
                    value={d.exercise}
                    onChange={(ev) => set(i, { exercise: ev.target.value })}
                    aria-invalid={Boolean(e.exercise)}
                    aria-describedby={e.exercise ? id("exercise-err") : undefined}
                    className={`${small} ${e.exercise ? "border-buoy" : "border-line"}`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChange(drafts.filter((_, j) => j !== i));
                    // El foco no se pierde: va al "Quitar" de la fila que queda en ese lugar, o a "Agregar".
                    requestAnimationFrame(() =>
                      (document.getElementById(`gym-${Math.min(i, drafts.length - 2)}-remove`) ?? document.getElementById("gym-add"))?.focus(),
                    );
                  }}
                  id={id("remove")}
                  aria-label={`Quitar ejercicio ${n}${d.exercise.trim() ? ` (${d.exercise.trim()})` : ""}`}
                  className="mb-0.5 grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line text-lg"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </div>
              {e.exercise && (
                <p id={id("exercise-err")} className="mt-1 text-[13px] font-semibold text-buoy">
                  {e.exercise}
                </p>
              )}

              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    // Sin ejemplos grises: un "40" vacío se confunde con un peso anotado.
                    ["sets", "Series", "numeric", undefined],
                    ["reps", "Reps", "numeric", undefined],
                    ["kg", "kg", "decimal", "—"],
                  ] as const
                ).map(([f, label, mode, ph]) => (
                  <div key={f}>
                    <label htmlFor={id(f)} className="text-[13px] font-semibold">
                      {label}
                      <span className="sr-only"> del ejercicio {n}</span>
                    </label>
                    <input
                      id={id(f)}
                      inputMode={mode}
                      enterKeyHint="next"
                      autoComplete="off"
                      placeholder={ph}
                      value={d[f]}
                      onChange={(ev) => set(i, { [f]: ev.target.value })}
                      aria-invalid={Boolean(e[f])}
                      aria-describedby={[e[f] ? id(`${f}-err`) : null, f === "kg" ? "gym-help" : null].filter(Boolean).join(" ") || undefined}
                      className={`${small} ${e[f] ? "border-buoy" : "border-line"}`}
                    />
                  </div>
                ))}
              </div>
              {(["sets", "reps", "kg"] as const).map(
                (f) =>
                  e[f] && (
                    <p key={f} id={id(`${f}-err`)} className="mt-1 text-[13px] font-semibold text-buoy">
                      {e[f]}
                    </p>
                  ),
              )}
            </li>
          );
        })}
      </ol>

      {formError && (
        <p role="alert" className="mt-2 text-[13px] font-semibold text-buoy">
          {formError}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          id="gym-add"
          type="button"
          disabled={full}
          onClick={() => {
            onChange([...drafts, emptyDraft()]);
            focusRow(drafts.length);
          }}
          className="min-h-11 rounded-full border-[1.5px] border-ink px-4 text-sm font-semibold disabled:opacity-50"
        >
          + Agregar ejercicio
        </button>
        {drafts.length > 0 && (
          <button
            type="button"
            disabled={full}
            // Para pirámides: copia la última fila (mismo ejercicio) y cambias el peso o las repeticiones.
            onClick={() => {
              onChange([...drafts, copyDraft(drafts[drafts.length - 1]!)]);
              focusRow(drafts.length, "kg");
            }}
            className="min-h-11 rounded-full border-[1.5px] border-line px-4 text-sm font-semibold disabled:opacity-50"
          >
            Repetir última fila
          </button>
        )}
      </div>
      <p aria-live="polite" className="mt-1 text-[13px] text-muted">
        {full ? `Llegaste al máximo de ${GYM_LIMITS.MAX_ROWS} ejercicios.` : ""}
      </p>
    </fieldset>
  );
}
