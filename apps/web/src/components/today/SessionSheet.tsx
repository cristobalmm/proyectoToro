"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RULES, type SessionChanges } from "@coach/core";
import { editPlan } from "@/app/actions/plan-edit";
import { longDateEs } from "@/lib/plan/dates";
import { INTENSITIES } from "@/lib/plan/intensity";
import { STALE } from "@/lib/plan/edit-flow";
import { saveFailure } from "@/lib/save-failure";
import {
  addGoalText,
  alternativeLabel,
  buildEditRequest,
  buildLogStep,
  canRemove,
  dayOptions,
  initialStatus,
  removeGoalText,
  statusOptions,
  type LogStep,
} from "@/lib/plan/edit-ui";
import type { SessionView } from "@/lib/plan/today-model";

type Intensity = SessionView["intensity"];
type Status = SessionView["status"];
type Warning = { rule: string; message: string; alternative: SessionChanges | null };

export type SessionSheetProps = {
  /** La sesión a editar; sin ella, se agrega una en `addDate`. */
  session?: SessionView;
  addDate?: string;
  today: string;
  weekStart: string;
  planId: string | null;
  sports: { id: string; name: string }[];
  /** Sesiones de la semana por día (para decir con honestidad qué pasa con la meta). */
  sessionsByDay: Record<string, SessionView[]>;
  /** Meta de días de esta semana. */
  weekTargetDays: number;
  preview: boolean;
  /** Recién empieza (ADR 0045): lo que agrega parte corto y suave. */
  starting?: boolean;
  /** Se cierra; `message` es lo que Hoy debe decir (guardado, avisos o que el plan cambió). */
  onClose: (message?: string) => void;
  /** "La hice": pasa al formulario de registro (ADR 0027). Todavía no se guarda nada. */
  onLog: (step: LogStep) => void;
};

const STATUS_LABEL: Record<Status, string> = { pending: "Pendiente", done: "La hice", skipped: "No la hice", moved: "Movida" };
const MAX_MIN = RULES.maxSessionMinutes;


/**
 * Hoja para editar una sesión de tu plan, quitarla o agregar una (ADR 0018). Usa <dialog> nativo, como la hoja
 * del día. Si la edición tiene advertencias, no guarda: muestra por qué es arriesgado, una alternativa y
 * "Guardar igual". Todo se guarda sobre el plan que ves (`planId`).
 */
export function SessionSheet({ session, addDate, today, weekStart, planId, sports, sessionsByDay, weekTargetDays, preview, starting = false, onClose, onLog }: SessionSheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const isAdd = !session;
  const startDate = session?.date ?? addDate ?? today;

  const [date, setDate] = useState(startDate);
  const [sportId, setSportId] = useState(session?.sportId ?? sports[0]?.id ?? "");
  const [duration, setDuration] = useState(String(session?.durationMin ?? (starting ? 30 : 45)));
  const [intensity, setIntensity] = useState<Intensity>(session?.intensity ?? (starting ? "easy" : "moderate"));
  // Nunca se elige un estado por ti: una pendiente de un día pasado parte sin estado (marca si la hiciste).
  const [status, setStatus] = useState<Status | null>(session ? initialStatus(session, today) : null);
  const [phase, setPhase] = useState<"form" | "confirm" | "remove">("form");
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pickStatus, setPickStatus] = useState(false);
  const confirmTitle = useRef<HTMLHeadingElement>(null);
  const removeTitle = useRef<HTMLHeadingElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  // Al cambiar de paso, el foco va a su título (así el lector de pantalla lee las advertencias); al volver, a Guardar.
  const firstPhase = useRef(true);
  useEffect(() => {
    if (firstPhase.current) {
      firstPhase.current = false;
      return;
    }
    (phase === "confirm" ? confirmTitle : phase === "remove" ? removeTitle : saveButton).current?.focus();
  }, [phase]);

  const days = isAdd ? [startDate] : dayOptions(startDate, today, weekStart, session.status);
  const statuses = statusOptions(date, today);
  const durationMin = Number(duration);
  const durationOk = Number.isInteger(durationMin) && durationMin >= 1 && durationMin <= MAX_MIN;
  // Agregar en un día pasado es registrar algo que hiciste: queda hecha. (Una alternativa puede cambiar el día.)
  const addingPast = isAdd && date < today;
  // Hecha: el tiempo, la distancia y la intensidad se anotan en el formulario de registro, no aquí.
  const logging = addingPast || (!isAdd && status === "done" && statuses.includes("done"));
  const counts = (x: SessionView) => x.status === "done" || (x.status === "pending" && x.date >= today);
  const dayCounts = (sessionsByDay[date] ?? []).some(counts);
  const otherCounts = session ? (sessionsByDay[session.date] ?? []).some((x) => x.id !== session.id && counts(x)) : false;
  // Si tu deporte ya no está en tu lista, se sigue mostrando (si no, el selector mostraría otro).
  const sportChoices =
    session && !sports.some((x) => x.id === session.sportId)
      ? [{ id: session.sportId, name: `${session.sportName} (ya no está en tus deportes)` }, ...sports]
      : sports;

  const close = () => {
    if (!pending) onClose();
  };

  /** Arma el pedido (lib/plan/edit-ui, con tests) y lo envía; `override` es una alternativa. */
  const submit = (override: SessionChanges = {}, accepted: string[] = []) => {
    const built = buildEditRequest({ session, values: { date, sportId, durationMin, intensity, status }, today, override });
    if (!built.ok) {
      // Una alternativa puede ser justo lo que ya tenía (p. ej. volver al tope): se dice, para no dejar la duda.
      if (built.error === "no_changes") onClose(Object.keys(override).length ? "Tu sesión queda como estaba." : undefined);
      else {
        setPickStatus(true);
        setPhase("form");
        setError("Marca si la hiciste o no.");
      }
      return;
    }
    send(built.request, accepted);
  };

  const send = (req: unknown, accepted: string[] = []) => {
    setError(null);
    if (preview || !planId) {
      setError("Vista previa: no se guarda.");
      return;
    }
    startTransition(async () => {
      // Si la acción falla (sin conexión, o un deploy nuevo mientras la app estaba abierta), se dice aquí: no se
      // rompe la pantalla y lo que elegiste sigue en la hoja.
      let r: Awaited<ReturnType<typeof editPlan>>;
      try {
        r = await editPlan(req, planId, accepted);
      } catch (e) {
        // Se queda en el paso actual (formulario, confirmación o quitar): su región aria-live lo anuncia.
        setError(saveFailure(e).message);
        return;
      }
      if (r.status === "saved") {
        onClose(r.notices.length ? `Guardado. ${r.notices.join(" ")}` : "Guardado. Tu plan ya está actualizado.");
      } else if (r.status === "needs_confirmation") {
        setWarnings(r.warnings);
        setPhase("confirm");
      } else if (r.message === STALE) {
        // El servidor ya revalidó Hoy: se cierra y se muestra el plan nuevo.
        router.refresh();
        onClose(r.message);
      } else {
        setError(r.message);
      }
    });
  };

  const save = () => {
    if (logging) {
      onLog(
        buildLogStep({
          session,
          values: { date, sportId, intensity, durationMin: durationOk ? durationMin : (session?.durationMin ?? 45) },
          sportName: sports.find((x) => x.id === sportId)?.name ?? session?.sportName ?? sportId,
          today,
        }),
      );
      return;
    }
    if (!durationOk) {
      setError(`La duración debe ser un número entero entre 1 y ${MAX_MIN} minutos.`);
      return;
    }
    submit();
  };

  const applyAlternative = (alt: SessionChanges) => {
    if (alt.date) setDate(alt.date);
    if (alt.durationMin !== undefined) setDuration(String(alt.durationMin));
    if (alt.intensity) setIntensity(alt.intensity);
    setPhase("form");
    submit(alt);
  };

  // La fecha va en minúscula a mitad de oración ("Natación, lunes 30 de noviembre").
  const dateText = (d: string) => longDateEs(d).toLocaleLowerCase("es-CL");
  const title = isAdd
    ? addingPast
      ? `Registrar una sesión del ${dateText(date)}`
      : `Agregar una sesión el ${dateText(date)}`
    : `${session.sportName}, ${dateText(session.date)}`;

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === ref.current && close()}
      onClose={() => onClose()}
      aria-labelledby="session-sheet-title"
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div
        aria-busy={pending}
        className="mx-auto max-h-[90dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="session-sheet-title" className="font-display text-[28px] font-extrabold leading-tight">
          {title}
        </h2>

        {phase === "form" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {isAdd && (
              <p className="mt-1.5 text-sm text-muted">
                {addingPast ? "Queda registrada como hecha y cuenta para tu meta de esa semana." : addGoalText({ dayCounts, weekTargetDays })}
              </p>
            )}
            {!isAdd && session.slot && <p className="mt-1.5 text-sm text-muted">{session.slot}</p>}
            {!isAdd && session.editedByUser && <p className="mt-1.5 text-sm text-muted">La editaste tú: el motor la conserva tal cual.</p>}
            {/* Hecha con el plan B: el deporte de abajo es el planificado; lo que hiciste está en tu registro. */}
            {!isAdd && session.status === "done" && session.doneSportId !== session.sportId && (
              <p className="mt-1.5 text-sm text-muted">Hiciste el plan B ({session.title.toLocaleLowerCase("es-CL")}): tu registro queda así.</p>
            )}
            {/* Por qué el motor la puso (ADR 0021): solo lo que realmente decidió, o la verdad de por qué no hay razones. */}
            {!isAdd && !session.editedByUser && session.why.length > 0 && (
              <details className="mt-3 rounded-xl border-[1.5px] border-line bg-white px-4 py-3">
                <summary className="cursor-pointer rounded text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                  ¿Por qué esta sesión?
                </summary>
                <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-[1.4] text-muted">
                  {session.why.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </details>
            )}

            <fieldset className="mt-4 flex flex-col gap-3" disabled={pending}>
              <legend className="sr-only">Datos de la sesión</legend>
              {!isAdd && (
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  Día
                  <select
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-12 rounded-xl border-[1.5px] border-line bg-white px-3 text-base font-normal"
                  >
                    {days.map((d) => (
                      <option key={d} value={d}>
                        {longDateEs(d)}
                        {d === today ? " (hoy)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1 text-sm font-semibold">
                Deporte
                <select
                  value={sportId}
                  onChange={(e) => setSportId(e.target.value)}
                  className="h-12 rounded-xl border-[1.5px] border-line bg-white px-3 text-base font-normal"
                >
                  {sportChoices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              {!isAdd && statuses.length > 1 && (
                <fieldset aria-invalid={pickStatus && !status} aria-describedby={pickStatus && !status ? "status-help" : undefined}>
                  <legend className="text-sm font-semibold">¿Cómo te fue?</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {statuses.map((st) => (
                      <label
                        key={st}
                        className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] px-3 text-sm ${status === st ? "border-ink bg-white" : "border-line bg-white/60"}`}
                      >
                        <input
                          type="radio"
                          name="status"
                          value={st}
                          checked={status === st}
                          onChange={() => {
                            setStatus(st);
                            setPickStatus(false);
                          }}
                          className="size-4 accent-[var(--ink)]"
                        />
                        {STATUS_LABEL[st]}
                      </label>
                    ))}
                  </div>
                  {session.status === "pending" && session.date < today && (
                    <p id="status-help" className={`mt-1 text-[13px] ${pickStatus && !status ? "text-buoy" : "text-muted"}`}>
                      Este día ya pasó: marca si la hiciste o no.
                    </p>
                  )}
                </fieldset>
              )}
              {logging ? (
                <p className="text-sm text-muted">En el paso siguiente anotas lo que hiciste: tiempo, intensidad y, según el deporte, distancia o ejercicios.</p>
              ) : (
                <>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Duración (minutos)
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_MIN}
                      step={1}
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      aria-invalid={!durationOk}
                      aria-describedby="duration-help"
                      className="h-12 rounded-xl border-[1.5px] border-line bg-white px-3 text-base font-normal"
                    />
                    <span id="duration-help" className="text-[13px] font-normal text-muted">
                      {durationOk ? `Entre 1 y ${MAX_MIN} minutos.` : `Escribe un número entero entre 1 y ${MAX_MIN}.`}
                    </span>
                  </label>
                  <fieldset>
                    <legend className="text-sm font-semibold">Intensidad</legend>
                    <div className="mt-1 flex flex-col gap-2">
                      {INTENSITIES.map((i) => (
                        <label
                          key={i.value}
                          className={`flex cursor-pointer items-start gap-3 rounded-[14px] border-[1.5px] p-3 ${intensity === i.value ? "border-ink bg-white" : "border-line bg-white/60"}`}
                        >
                          <input
                            type="radio"
                            name="intensity"
                            value={i.value}
                            checked={intensity === i.value}
                            onChange={() => setIntensity(i.value)}
                            className="mt-1 size-4 accent-[var(--ink)]"
                          />
                          <span>
                            <span className="block font-semibold">{i.label}</span>
                            <span className="block text-[13px] text-muted">{i.help}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}
            </fieldset>

            <p className="mt-3 min-h-5 text-sm" aria-live="polite">
              {pending ? "Guardando…" : error ? <span className="text-buoy">{error}</span> : ""}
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
                ref={saveButton}
                type="submit"
                aria-disabled={pending || (preview && !logging)}
                onClick={(e) => pending && e.preventDefault()}
                className="h-[52px] flex-[2] rounded-2xl bg-btn font-semibold text-btn-text aria-disabled:opacity-60"
              >
                {pending ? "Guardando…" : logging ? "Seguir" : isAdd ? "Agregar" : "Guardar"}
              </button>
            </div>
            {!isAdd && canRemove(session, today) && (
              <button
                type="button"
                onClick={() => setPhase("remove")}
                disabled={pending}
                className="mt-3 h-11 w-full rounded-2xl text-sm font-semibold text-buoy underline-offset-2 hover:underline"
              >
                Quitar esta sesión
              </button>
            )}
            {preview && <p className="mt-2 text-center text-xs text-muted">Vista previa: no se guarda.</p>}
          </form>
        )}

        {phase === "confirm" && (
          <section aria-labelledby="confirm-title" className="mt-3">
            <h3 id="confirm-title" ref={confirmTitle} tabIndex={-1} className="text-lg font-bold outline-none">
              Antes de guardar, ojo:
            </h3>
            <ul className="mt-2 flex flex-col gap-2.5">
              {warnings.map((w) => {
                const label = alternativeLabel(w.alternative);
                return (
                  <li key={w.rule} className="rounded-[14px] border-[1.5px] border-[#8a5a00] bg-white p-3">
                    <p className="text-[14px] leading-[1.45]">{w.message}</p>
                    {label && w.alternative ? (
                      <button
                        type="button"
                        onClick={() => applyAlternative(w.alternative!)}
                        disabled={pending}
                        className="mt-2 h-11 w-full rounded-xl bg-btn px-3 text-sm font-semibold text-btn-text disabled:opacity-60"
                      >
                        {label}
                      </button>
                    ) : (
                      <p className="mt-1.5 text-[13px] text-muted">No encontré una alternativa segura para esta semana.</p>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 min-h-5 text-sm" aria-live="polite">
              {pending ? "Guardando…" : error ? <span className="text-buoy">{error}</span> : ""}
            </p>
            <div className="mt-2 flex gap-2.5">
              <button
                type="button"
                onClick={() => setPhase("form")}
                disabled={pending}
                className="h-[52px] flex-1 rounded-2xl border-[1.5px] border-line font-semibold disabled:opacity-60"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => submit({}, warnings.map((w) => w.rule))}
                disabled={pending}
                className="h-[52px] flex-[2] rounded-2xl border-[1.5px] border-ink font-semibold disabled:opacity-60"
              >
                Guardar igual
              </button>
            </div>
          </section>
        )}

        {phase === "remove" && session && (
          <section aria-labelledby="remove-title" className="mt-3">
            <h3 id="remove-title" ref={removeTitle} tabIndex={-1} className="text-lg font-bold outline-none">
              ¿Qué hacemos con esta sesión?
            </h3>
            <div className="mt-3 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => send({ kind: "remove", sessionId: session.id, mode: "fewer" })}
                disabled={pending}
                className="rounded-[16px] border-[1.5px] border-line bg-white p-3 text-left disabled:opacity-60"
              >
                <span className="block font-semibold">Entrenar un día menos esta semana</span>
                <span className="block text-[13px] text-muted">{removeGoalText({ otherCounts, weekTargetDays })}</span>
              </button>
              <button
                type="button"
                onClick={() => send({ kind: "remove", sessionId: session.id, mode: "relocate" })}
                disabled={pending}
                className="rounded-[16px] border-[1.5px] border-line bg-white p-3 text-left disabled:opacity-60"
              >
                <span className="block font-semibold">Ponla otro día</span>
                <span className="block text-[13px] text-muted">Tu meta no cambia: el motor la pone en otro de tus horarios.</span>
              </button>
            </div>
            <p className="mt-3 min-h-5 text-sm" aria-live="polite">
              {pending ? "Guardando…" : error ? <span className="text-buoy">{error}</span> : ""}
            </p>
            <button
              type="button"
              onClick={() => setPhase("form")}
              disabled={pending}
              className="mt-2 h-[52px] w-full rounded-2xl border-[1.5px] border-line font-semibold disabled:opacity-60"
            >
              Volver
            </button>
          </section>
        )}
      </div>
    </dialog>
  );
}
