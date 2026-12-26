"use client";

import { startingDuration, validateSetup, type DayPart, type Experience, type SetupInput } from "@coach/core";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { draftKey, restoreDraft, sameSetup, serializeDraft, type SetupValues } from "@/lib/setup-draft";
import { setupMessage } from "@/lib/setup-messages";
import { saveSetup, type SetupState } from "./actions";
import { saveFailure } from "@/lib/save-failure";
import { submitKeeping } from "@/lib/submit-keeping";

export type CatalogSport = { id: string; name: string; requirements: string[]; defaultDuration: number };

type Props = {
  catalog: CatalogSport[];
  initial: SetupInput;
  canSave: boolean;
  /** La base ya puede guardar cómo partes (migración 0026). */
  asksExperience: boolean;
  /** De quién es el borrador de este teléfono; sin cuenta (vista previa) no se guarda borrador. */
  userId: string | null;
  /** Si la barra inferior está visible, la barra de guardar va encima de ella. */
  withNav?: boolean;
};

const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const PARTS: { id: DayPart; label: string; hint: string }[] = [
  { id: "morning", label: "Mañana", hint: "7 a 12" },
  { id: "afternoon", label: "Tarde", hint: "12 a 18" },
  { id: "evening", label: "Noche", hint: "18 a 22" },
];

const LEVELS: { id: Experience; label: string; hint: string }[] = [
  { id: "beginner", label: "Recién empiezo", hint: "O vuelvo después de meses sin hacer deporte" },
  { id: "regular", label: "Ya entreno", hint: "Hago deporte todas o casi todas las semanas" },
];

const clamp = (n: number) => Math.min(240, Math.max(10, Math.round(n)));

function requirementText(reqs: string[]): string {
  if (reqs.length === 0) return "Lo puedes hacer en cualquier lugar";
  const names: Record<string, string> = {
    pool: "piscina",
    court: "cancha de tenis",
    field: "cancha de fútbol",
    gym: "gimnasio",
    partner: "compañero",
  };
  const list = reqs.map((r) => names[r] ?? r);
  return `Necesita ${list.length > 1 ? `${list.slice(0, -1).join(", ")} y ${list.at(-1)}` : list[0]}`;
}

export function SetupForm({ catalog, initial, canSave, asksExperience, userId, withNav = false }: Props) {
  const [durations, setDurations] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(
      catalog.map((s) => [s.id, initial.sports.find((x) => x.sportId === s.id)?.typicalDurationMin ?? null]),
    ),
  );
  // Mientras el usuario escribe, se guarda el texto tal cual (puede quedar vacío un momento).
  const [durationText, setDurationText] = useState<Record<string, string>>({});
  const [experience, setExperience] = useState<Experience | null>(initial.experience ?? null);
  const [targetDays, setTargetDays] = useState(initial.targetDaysPerWeek);
  const [focus, setFocus] = useState<string | null>(initial.focusSportId);
  const [slots, setSlots] = useState<Set<string>>(
    () => new Set(initial.availability.flatMap((d) => d.parts.map((p) => `${d.weekday}_${p}`))),
  );

  // Lo guardado, en la misma forma que el formulario: sirve para saber si hay cambios sin guardar.
  const saved = useMemo<SetupValues>(
    () => ({
      experience: initial.experience ?? null,
      targetDays: initial.targetDaysPerWeek,
      focus: initial.focusSportId,
      durations: Object.fromEntries(initial.sports.map((s) => [s.sportId, s.typicalDurationMin])),
      slots: initial.availability.flatMap((d) => d.parts.map((p) => `${d.weekday}_${p}`)),
    }),
    [initial],
  );
  // Incluye los minutos a medio escribir: si iPhone cierra la app con el teclado abierto, tampoco se pierden.
  const values = useMemo<SetupValues>(() => {
    const typed = Object.entries(durationText)
      .filter(([id, t]) => durations[id] != null && t.trim() !== "" && clamp(Number(t)) === Number(t))
      .map(([id, t]) => [id, Number(t)]);
    return { experience, targetDays, focus, durations: { ...durations, ...Object.fromEntries(typed) }, slots: [...slots] };
  }, [experience, targetDays, focus, durations, durationText, slots]);
  const dirty = !sameSetup(values, saved);
  // Lo que hay ahora, también si cambias algo mientras se guarda.
  const latest = useRef({ values, saved });
  useEffect(() => {
    latest.current = { values, saved };
  }, [values, saved]);
  const sending = useRef(false);
  /** Lo que se envió la última vez: si ya lo cambiaste, sus errores no se siguen mostrando. */
  const [sent, setSent] = useState<SetupValues | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const submitButton = useRef<HTMLButtonElement>(null);
  const show = (v: SetupValues) => {
    setExperience(v.experience);
    setTargetDays(v.targetDays);
    setFocus(v.focus);
    setDurations(Object.fromEntries(catalog.map((s) => [s.id, v.durations[s.id] ?? null])));
    setSlots(new Set(v.slots));
    setDurationText({});
  };

  // Borrador (UX-2): si sales sin guardar, al volver está lo que cambiaste. Se lee después del primer dibujo porque
  // el servidor no lo conoce, y recién entonces se empieza a escribir (si no, se borraría al abrir).
  const [draftRead, setDraftRead] = useState(false);
  useEffect(() => {
    if (!userId) return;
    const draft = restoreDraft(readDraft(userId), saved, catalog.map((s) => s.id));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el borrador vive en el navegador
    if (draft) show(draft);
    setDraftRead(true);
    // Solo al abrir: después manda el formulario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- patrón anterior a Next 16 (ADR 0033)
    if (dirty) setDiscarded(false);
    // Mientras se guarda manda la marca de "enviado" (abajo).
    if (userId && draftRead && !sending.current) writeDraft(userId, dirty ? serializeDraft(saved, values) : null);
  }, [userId, draftRead, dirty, saved, values]);

  // Si la acción falla (versión nueva de la app, sin conexión), se dice aquí y no se pierde lo elegido.
  // saveFailure deja pasar el redirect("/") del guardado exitoso.
  const [state, formAction, saving] = useActionState<SetupState, FormData>(async (prev, fd) => {
    // Si se guarda, el servidor redirige y esta pantalla no alcanza a borrar el borrador: queda marcado como enviado.
    const mark = (submitted: boolean) => {
      const now = latest.current;
      if (userId) writeDraft(userId, sameSetup(now.values, now.saved) ? null : serializeDraft(now.saved, now.values, submitted));
    };
    sending.current = true;
    setSent(latest.current.values);
    mark(true);
    try {
      const result = await saveSetup(prev, fd);
      mark(false);
      return result;
    } catch (e) {
      const failure = saveFailure(e);
      // Sin señal o con una versión nueva no se guardó; con otro error no se sabe, y la marca queda.
      if (failure.reason !== "unknown") mark(false);
      return { errors: [], saveError: failure.message };
    } finally {
      sending.current = false;
    }
  }, { errors: [] });

  // La misma validación que corre en el servidor, en vivo: el usuario ve la verdad antes de guardar.
  const live = useMemo(() => {
    const input: SetupInput = {
      ...(asksExperience ? { experience } : {}),
      targetDaysPerWeek: targetDays,
      focusSportId: focus,
      sports: Object.entries(durations)
        .filter(([, d]) => d !== null)
        .map(([sportId, d]) => ({ sportId, typicalDurationMin: d as number })),
      availability: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        parts: PARTS.map((p) => p.id).filter((p) => slots.has(`${weekday}_${p}`)),
      })),
    };
    return validateSetup(input);
  }, [asksExperience, experience, targetDays, focus, durations, slots]);

  const chosen = catalog.filter((s) => durations[s.id] != null);
  const freqError = live.errors.find((e) => e.field === "frequency");
  const focusError = live.errors.find((e) => e.field === "focus");
  const availableDays = new Set([...slots].map((k) => k.split("_")[0])).size;

  /** Deportes marcados en esta visita cuya duración nadie ha tocado. */
  const [proposed, setProposed] = useState<Set<string>>(new Set());
  const markProposed = (id: string, on: boolean) =>
    setProposed((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggleSport = (sport: CatalogSport) => {
    const turningOff = durations[sport.id] != null;
    markProposed(sport.id, !turningOff);
    dropText(sport.id);
    setDurations((d) => ({ ...d, [sport.id]: d[sport.id] === null ? startingDuration(sport.id, sport.defaultDuration, experience) : null }));
    // Si desmarcas el deporte foco, deja de ser foco.
    if (turningOff && focus === sport.id) setFocus(null);
  };
  // Cambia solo las duraciones que propusimos en esta visita; las guardadas y las que ajustaste quedan igual.
  const chooseLevel = (level: Experience) => {
    setExperience(level);
    setDurations((d) =>
      Object.fromEntries(
        catalog.map((s) => {
          const now = d[s.id] ?? null;
          return [s.id, now !== null && proposed.has(s.id) ? startingDuration(s.id, s.defaultDuration, level) : now];
        }),
      ),
    );
  };
  const dropText = (id: string) =>
    setDurationText((t) => {
      const next = { ...t };
      delete next[id];
      return next;
    });
  const stepDuration = (id: string, delta: number) => {
    markProposed(id, false);
    dropText(id);
    setDurations((d) => ({ ...d, [id]: clamp((d[id] ?? 0) + delta) }));
  };
  const commitDuration = (id: string) => {
    const text = durationText[id];
    if (text === undefined) return;
    markProposed(id, false);
    const n = Number(text);
    setDurations((d) => ({ ...d, [id]: Number.isFinite(n) && text.trim() !== "" ? clamp(n) : (d[id] ?? 45) }));
    dropText(id);
  };
  const toggleSlot = (key: string) =>
    setSlots((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Lo que se muestra: si el formulario tiene errores, los actuales (en vivo); si no, lo que
  // solo el servidor puede saber (deporte desconocido, fallo al guardar). Sin duplicados.
  const messages = [
    ...new Set(
      live.ok
        ? [...(sent && sameSetup(sent, values) ? state.errors.map(setupMessage) : []), state.saveError].filter((m): m is string => Boolean(m))
        : live.errors.map(setupMessage),
    ),
  ];

  return (
    <form
      action={formAction}
      onSubmit={submitKeeping(formAction, saving)}
      className={withNav ? "pb-72" : "pb-52"}>
      {/* 0. Cómo partes (ADR 0045) */}
      {asksExperience && (
        <section className="px-6 pt-8" aria-labelledby="level-title">
          <input type="hidden" name="asksExperience" value="1" />
          <h2 id="level-title" className="font-display text-[26px] font-extrabold leading-none">
            ¿Cómo partes?
          </h2>
          <div role="radiogroup" aria-labelledby="level-title" className="mt-4 flex flex-col gap-2">
            {LEVELS.map((l) => (
              <label
                key={l.id}
                className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-line bg-white px-4 py-2.5 has-[:checked]:border-ink has-[:checked]:bg-day-active has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[#f4b942]"
              >
                <input
                  type="radio"
                  name="experience"
                  value={l.id}
                  checked={experience === l.id}
                  onChange={() => chooseLevel(l.id)}
                  className="size-5 accent-[var(--ink)]"
                />
                <span>
                  <span className="block text-base font-semibold">{l.label}</span>
                  <span className="block text-[13px] text-muted">{l.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <div aria-live="polite">
            {experience === "beginner" && (
              <p className="mt-3 text-[14px] leading-[1.45] text-muted">
                Partimos con sesiones cortas y suaves, y te explicamos los ejercicios. Si tienes una enfermedad del corazón, de los
                riñones o diabetes, o si al moverte sientes dolor en el pecho, mareos o te falta el aire más de lo normal, habla
                con un médico antes de empezar.
              </p>
            )}
          </div>
        </section>
      )}

      {/* 1. Deportes */}
      <section className="px-6 pt-8" aria-labelledby="sports-title">
        <h2 id="sports-title" className="font-display text-[26px] font-extrabold leading-none">
          Tus deportes
        </h2>
        <p className="mt-1.5 text-sm text-muted">{experience === "beginner" ? "Marca los que quieres hacer y cuánto tiempo puedes darle a cada sesión." : "Marca los que practicas y cuánto dura una sesión normal."}</p>
        <ul className="mt-4 flex flex-col gap-2.5">
          {catalog.map((sport) => {
            const duration = durations[sport.id] ?? null;
            const checked = duration !== null;
            return (
              <li
                key={sport.id}
                className={`rounded-[18px] border-[1.5px] p-4 transition-colors ${checked ? "border-ink bg-day-active" : "border-line bg-white"}`}
              >
                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    name="sport"
                    value={sport.id}
                    checked={checked}
                    onChange={() => toggleSport(sport)}
                    className="size-5 accent-[var(--ink)]"
                  />
                  <span className="flex-1">
                    <span className="block text-base font-semibold">{sport.name}</span>
                    <span className="block text-[13px] text-muted">{requirementText(sport.requirements)}</span>
                  </span>
                </label>
                {checked && (
                  <div className="mt-3 flex items-center gap-2 pl-8">
                    <span className="mr-auto text-sm" aria-hidden="true">
                      Duración
                    </span>
                    <button
                      type="button"
                      onClick={() => stepDuration(sport.id, -5)}
                      aria-label={`Restar 5 minutos a ${sport.name}`}
                      className="size-11 rounded-xl border-[1.5px] border-line bg-white text-lg font-semibold"
                    >
                      −
                    </button>
                    <input
                      name={`duration_${sport.id}`}
                      type="number"
                      required
                      inputMode="numeric"
                      min={10}
                      max={240}
                      step={5}
                      value={durationText[sport.id] ?? String(duration)}
                      aria-label={`Duración de ${sport.name}, en minutos`}
                      onChange={(e) => setDurationText((t) => ({ ...t, [sport.id]: e.target.value }))}
                      onBlur={() => commitDuration(sport.id)}
                      className="h-11 w-16 rounded-xl border-[1.5px] border-line bg-white text-center font-display text-xl font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => stepDuration(sport.id, 5)}
                      aria-label={`Sumar 5 minutos a ${sport.name}`}
                      className="size-11 rounded-xl border-[1.5px] border-line bg-white text-lg font-semibold"
                    >
                      +
                    </button>
                    <span className="text-sm text-muted">min</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* 2. Horarios: opciones, no compromisos (ADR 0017) */}
      <section className="px-6 pt-9" aria-labelledby="slots-title">
        <h2 id="slots-title" className="font-display text-[26px] font-extrabold leading-none">
          ¿Cuándo podrías entrenar?
        </h2>
        <p className="mt-1.5 text-sm text-muted">
          Marca todas las franjas en que normalmente tienes tiempo. Son opciones: el plan elige las mejores.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {DAYS.map((day, weekday) => (
            <fieldset key={day} className="grid grid-cols-[88px_repeat(3,minmax(0,1fr))] items-center gap-2">
              <legend className="sr-only">{day}</legend>
              <span className="text-sm font-semibold" aria-hidden="true">
                {day}
              </span>
              {PARTS.map((part) => {
                const key = `${weekday}_${part.id}`;
                const on = slots.has(key);
                return (
                  <label
                    key={part.id}
                    className={`flex h-12 cursor-pointer flex-col items-center justify-center rounded-xl border-[1.5px] text-[13px] font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[#f4b942] ${on ? "border-card bg-card text-white" : "border-line bg-white text-ink"}`}
                  >
                    <input
                      type="checkbox"
                      name={`slot_${key}`}
                      checked={on}
                      onChange={() => toggleSlot(key)}
                      className="sr-only"
                    />
                    {part.label}
                    <span className={`text-[11px] font-normal ${on ? "text-card-text" : "text-muted"}`}>{part.hint}</span>
                  </label>
                );
              })}
            </fieldset>
          ))}
        </div>
      </section>

      {/* 3. Frecuencia: la meta */}
      <section className="px-6 pt-9" aria-labelledby="freq-title">
        <h2 id="freq-title" className="font-display text-[26px] font-extrabold leading-none">
          ¿Cuántos días a la semana?
        </h2>
        <p id="freq-help" className="mt-1.5 text-sm text-muted">
          Tu meta. El plan los reparte entre tus horarios, dejando días para recuperarte.
          {availableDays > 0 && ` Marcaste horarios en ${availableDays} ${availableDays === 1 ? "día" : "días"}.`}
        </p>
        <div
          role="radiogroup"
          aria-labelledby="freq-title"
          aria-invalid={freqError ? true : undefined}
          className="mt-4 grid grid-cols-7 gap-1.5"
        >
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <label
              key={n}
              className="flex h-12 cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-line bg-white font-display text-xl font-bold has-[:checked]:border-card has-[:checked]:bg-card has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[#f4b942]"
            >
              <input
                type="radio"
                name="targetDays"
                value={n}
                checked={targetDays === n}
                onChange={() => setTargetDays(n)}
                aria-describedby={freqError ? "freq-help freq-error" : "freq-help"}
                className="sr-only"
              />
              <span aria-hidden="true">{n}</span>
              <span className="sr-only">{n === 1 ? "1 día" : `${n} días`}</span>
            </label>
          ))}
        </div>
        {freqError && (
          <p id="freq-error" className="mt-2 text-sm text-buoy">
            {setupMessage(freqError)}
          </p>
        )}
      </section>

      {/* 4. Deporte foco (opcional) */}
      <section className="px-6 pt-9" aria-labelledby="focus-title">
        <h2 id="focus-title" className="font-display text-[26px] font-extrabold leading-none">
          ¿En qué quieres progresar más?
        </h2>
        <p id="focus-help" className="mt-1.5 text-sm text-muted">
          Ese deporte recibe la mayoría de las sesiones y las exigentes. Cuando tengas historial, una por semana será un
          poco más larga. Los demás deportes suman base.
        </p>
        {chosen.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Primero marca al menos un deporte.</p>
        ) : (
          <div
            role="radiogroup"
            aria-labelledby="focus-title"
            aria-invalid={focusError ? true : undefined}
            className="mt-4 flex flex-col gap-2"
          >
            {[{ id: "", name: "Ninguno en particular" }, ...chosen].map((s) => (
              <label
                key={s.id || "none"}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-line bg-white px-4 has-[:checked]:border-ink has-[:checked]:bg-day-active has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[#f4b942]"
              >
                <input
                  type="radio"
                  name="focus"
                  value={s.id}
                  checked={(focus ?? "") === s.id}
                  onChange={() => setFocus(s.id || null)}
                  aria-describedby={focusError ? "focus-help focus-error" : "focus-help"}
                  className="size-5 accent-[var(--ink)]"
                />
                <span className="text-base font-semibold">{s.name}</span>
              </label>
            ))}
          </div>
        )}
        {focusError && (
          <p id="focus-error" className="mt-2 text-sm text-buoy">
            {setupMessage(focusError)}
          </p>
        )}
      </section>

      {/* Honestidad en vivo: advertencias que no bloquean */}
      <div aria-live="polite">
        {live.warnings.length > 0 && (
          <section className="mx-6 mt-8 flex gap-3 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
            <span className="mt-1.5 size-3 shrink-0 rounded-full bg-buoy" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold">Siendo directo</h2>
              {live.warnings.map((w) => (
                <p key={w.code} className="mt-1 text-[15px] leading-[1.45]">
                  {setupMessage(w)}
                </p>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Barra de guardado */}
      <div className={`fixed inset-x-0 border-t border-line bg-page/95 backdrop-blur ${withNav ? "bottom-[calc(68px+env(safe-area-inset-bottom))]" : "bottom-0"}`}>
        <div className={`mx-auto max-w-[430px] px-6 pt-3 ${withNav ? "pb-3" : "pb-[max(24px,env(safe-area-inset-bottom))]"}`}>
          <div id="setup-status" aria-live="polite" className={`mb-2 text-sm ${live.ok ? "text-buoy" : "text-muted"}`}>
            {messages.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
          <div role="status">
            {canSave && dirty && <p className="float-left flex h-11 items-center text-sm font-semibold">Tienes cambios sin guardar.</p>}
            {!dirty && discarded && <p className="sr-only">Cambios descartados.</p>}
          </div>
          {canSave && dirty && (
            <div className="mb-1 flex justify-end text-sm">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  show(saved);
                  setDiscarded(true);
                  // Este botón desaparece: el foco pasa al que queda.
                  submitButton.current?.focus();
                }}
                className="h-11 px-1 font-semibold underline underline-offset-4">
                Descartar
              </button>
            </div>
          )}
          <button
            ref={submitButton}
            type="submit"
            disabled={!canSave || saving}
            aria-describedby="setup-status"
            className="h-12 w-full rounded-[14px] bg-card text-base font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {saving ? "Guardando…" : "Guardar mi semana"}
          </button>
          {!canSave && <p className="mt-2 text-xs text-muted">Vista previa: conecta Supabase para guardar.</p>}
        </div>
      </div>
    </form>
  );
}

// Sin almacenamiento (modo privado estricto, lleno) el formulario funciona igual, solo que sin borrador.
function readDraft(userId: string): string | null {
  try {
    return window.localStorage.getItem(draftKey(userId));
  } catch {
    return null;
  }
}
function writeDraft(userId: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(draftKey(userId));
    else window.localStorage.setItem(draftKey(userId), value);
  } catch {
    // Nada que hacer: se pierde solo el borrador.
  }
}
