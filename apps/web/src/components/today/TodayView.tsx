"use client";

import Link from "next/link";
import { AchievementBull } from "@/components/brand/AchievementBull";
import { WeekRing } from "@/components/brand/WeekRing";
import { RememberTheme } from "@/components/brand/RememberTheme";
import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { setSessionStatus, type CheckinStatus } from "@/app/actions/checkin";
import { BottomNav } from "@/components/nav/BottomNav";
import { saveFailure } from "@/lib/save-failure";
import { longDateEs, weekdayNameEs } from "@/lib/plan/dates";
import { adjustmentLabel } from "@/lib/plan/day-adjust";
import { loggedSummary } from "@/lib/plan/log-input";
import { intensityInfo } from "@/lib/plan/intensity";
import { buildLogStep, type LogStep } from "@/lib/plan/edit-ui";
import { applyStatus } from "@/lib/plan/apply-status";
import { CouldNotSheet } from "./CouldNotSheet";
import { DaySheet } from "./DaySheet";
import { MetricCarousel } from "./MetricCarousel";
import { LogSheet } from "./LogSheet";
import { PostSessionSheet } from "./PostSessionSheet";
import { SessionDetailSheet } from "./SessionDetailSheet";
import { SessionSheet } from "./SessionSheet";
import { WeekRecapCard } from "./WeekRecapCard";
import { canRelocateToday, consistencyNow, honestText, type DayStatus, type SessionView, type TodayModel } from "@/lib/plan/today-model";
import { consistencySlide } from "@/lib/plan/metric-slides";
import { unmarkedOf, weekPartOf } from "@/lib/plan/previous-week";
import { streakLine } from "@/lib/plan/week-step-text";
import { themeInfo } from "@/lib/sport-theme";

type Props = {
  model: TodayModel;
  dateLabel: string;
  /** Saludo, Ajustes y Salir (solo con usuario). */
  account?: ReactNode;
  /** Vista previa sin Supabase: los toques cambian solo la pantalla. */
  preview?: boolean;
  /** Avisos opcionales: progresión sugerida y "Toca pesarte" (solo cuando corresponde). */
  notice?: ReactNode;
  /** Por qué cambió el plan hoy (adaptación diaria), si cambió. */
  planNote?: string | null;
};

const DOT: Record<DayStatus, string> = {
  done: "bg-done border-done",
  missed: "bg-white border-buoy",
  unmarked: "bg-white border-ink border-dashed",
  planned: "bg-white border-ink",
  rest: "bg-line border-line",
};
/** Qué pasó con la sesión de hoy: igual en la tarjeta y en su detalle. */
const sessionStatusText = (s: SessionView) =>
  s.status === "done"
    ? `Registrado: ${loggedSummary({ ...(s.logged ?? { durationMin: s.durationMin }), sportId: s.doneSportId })}.`
    : s.status === "skipped"
      ? "Quedó como no hecha."
      : "Planificada para hoy.";
/** Lleva el foco a un día de la fila; si la fila muestra la otra semana, al botón que las cambia. */
const focusDay = (date: string) =>
  requestAnimationFrame(() =>
    (document.querySelector<HTMLElement>(`[data-day="${date}"]`) ?? document.querySelector<HTMLElement>("[data-week-toggle]"))?.focus(),
  );
const DAY_LABEL: Record<DayStatus, string> = {
  done: "cumplido",
  missed: "no cumplido",
  unmarked: "sin marcar",
  planned: "planificado",
  rest: "descanso",
};

export function TodayView({ model, dateLabel, account, preview = false, notice, planNote }: Props) {
  const [localModel, setLocalModel] = useState(model);
  const [optimistic, addOptimistic] = useOptimistic(model, applyStatus);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const m = preview ? localModel : optimistic;
  // La constancia se recalcula desde lo que se ve (registro optimista); el resto viene del servidor.
  const now = consistencyNow(m);
  // Los días ya están en el aro: el carrusel parte con lo que no se ve en otra parte y deja la constancia al final (ADR 0041).
  const liveSlides = [...m.slides.slice(1), consistencySlide(now, now.streak)];
  const info = themeInfo(m.theme);

  const change = (id: string, status: CheckinStatus) => {
    setError(null);
    if (preview) {
      setLocalModel((cur) => applyStatus(cur, { id, status }));
      return;
    }
    startTransition(async () => {
      addOptimistic({ id, status });
      try {
        const result = await setSessionStatus(id, status);
        if (result.error) setError(result.error);
      } catch (e) {
        // El cambio optimista se deshace solo. Si la app se actualizó, se recarga (aquí no hay nada escrito que perder).
        const f = saveFailure(e);
        if (f.reason === "new_version") window.location.reload();
        else setError(f.message);
      }
    });
  };

  // Hoja "Registrar sesión": al cerrarla, el foco vuelve al botón que la abrió.
  // Guarda una copia: al registrar, el plan puede traer otros ids (ADR 0036) y la hoja no debe desmontarse antes de avisar.
  const [loggingSession, setLogging] = useState<SessionView | null>(null);
  // ¿Se abrió para corregir una sesión ya hecha? Entonces sus logros no se celebran de nuevo.
  const correcting = useRef(false);
  const closeLog = useCallback(() => {
    setLogging((s) => {
      if (s) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-log="${s.id}"]`)?.focus());
      return null;
    });
  }, []);

  // Tarjeta de una sesión hecha (fase 3a-6): al registrarla o al tocar "Ver resumen".
  const [cardFor, setCardFor] = useState<{ id: string; justSaved: boolean; celebrate?: boolean; focus: string } | null>(null);
  const openCard = cardFor ? (m.cards[cardFor.id] ?? m.previousWeek?.cards[cardFor.id]) : undefined;
  const cardFromLastWeek = Boolean(cardFor && !m.cards[cardFor.id] && m.previousWeek?.cards[cardFor.id]);
  // Si la tarjeta no llegó con el plan actualizado (sesión reemplazada, error), no queda nada colgando: se cierra
  // y el foco vuelve a la sesión. Así nunca aparece sola más tarde.
  // (Con 2 s de margen: el plan actualizado puede llegar un instante después del guardado.)
  useEffect(() => {
    if (!cardFor || openCard) return;
    const focus = cardFor.focus;
    const t = setTimeout(() => {
      setCardFor(null);
      document.querySelector<HTMLElement>(focus)?.focus();
    }, 2000);
    return () => clearTimeout(t);
  }, [cardFor, openCard]);
  const closeCard = useCallback(() => {
    setCardFor((cur) => {
      if (cur) requestAnimationFrame(() => document.querySelector<HTMLElement>(cur.focus)?.focus());
      return null;
    });
  }, [setCardFor]);

  // Detalle de una sesión de hoy al tocar su tarjeta (UX-1b).
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const detailSession = m.todaySessions.find((s) => s.id === detailFor);
  const closeDetail = useCallback(() => {
    setDetailFor((id) => {
      if (id) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-detail="${id}"]`)?.focus());
      return null;
    });
  }, []);

  // "No pude": elegir entre otro día o dejarla como no hecha (UX-2).
  const [couldNot, setCouldNot] = useState<string | null>(null);
  const couldNotSession = m.todaySessions.find((s) => s.id === couldNot && s.status === "pending");

  const [openDay, setOpenDay] = useState<string | null>(null);
  // Con plan, todos los días se pueden tocar: desde hoy para ajustarlos, los pasados para corregir lo registrado.
  const canOpen = (d: { editable: boolean }) => d.editable || m.planId !== null;
  // La fila de días muestra esta semana o la anterior, que todavía se puede corregir (ADR 0035).
  const [showPrevious, setShowPrevious] = useState(false);
  const previous = m.previousWeek;
  const shown = showPrevious && previous ? previous : m;
  const openPart = openDay ? weekPartOf(m, openDay) : m;
  const openDayView = openPart.days.find((d) => d.date === openDay && canOpen(d)) ?? null;
  // Hoja de una sesión (editar) o para agregar una en un día (ADR 0018).
  const [editing, setEditing] = useState<{ sessionId?: string; addDate?: string; fromDay: string; focus?: string } | null>(null);
  const editingPart = editing ? weekPartOf(m, editing.fromDay) : m;
  const editingSession = editing?.sessionId ? Object.values(editingPart.sessionsByDay).flat().find((s) => s.id === editing.sessionId) : undefined;
  // Si la sesión ya no está (el plan se actualizó), no se abre una hoja vacía: se vuelve al día.
  useEffect(() => {
    if (editing?.sessionId && !editingSession) {
      const day = editing.fromDay;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- patrón anterior a Next 16 (ADR 0033)
      setEditing(null);
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus());
    }
  }, [editing, editingSession]);
  // Lo que dijo el servidor al guardar (avisos honestos, o que el plan cambió).
  const [flash, setFlash] = useState<string | null>(null);
  const closeEditing = useCallback((message?: string) => {
    setEditing((cur) => {
      if (cur) {
        // Al guardar, el plan nuevo trae otras sesiones (otros ids): el foco va al día, que siempre está.
        const selector = (!message && cur.focus) || `[data-day="${cur.fromDay}"]`;
        requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
      }
      return null;
    });
    if (message) setFlash(message);
  }, [setEditing, setFlash]);
  // "La hice" desde editar o agregar: el mismo formulario de registro, con el cambio al plan si lo hay (ADR 0027).
  // Guarda una copia de la sesión: al guardar, el plan nuevo trae otros ids.
  const [logStep, setLogStep] = useState<(LogStep & { fromDay: string; planId: string | null }) | null>(null);
  const closeLogStep = useCallback((message?: string) => {
    setLogStep((cur) => {
      if (cur) focusDay(cur.fromDay);
      return null;
    });
    if (message) setFlash(message);
  }, [setLogStep, setFlash]);
  // "¿La hiciste?" (ADR 0035): lo que quedó sin marcar se pregunta de a una, la más reciente primero.
  const [answered, setAnswered] = useState<string[]>([]);
  const unmarked = unmarkedOf(m).filter((s) => !answered.includes(s.id));
  const asking = unmarked[0];
  const didIt = (s: SessionView) => {
    setFlash(null);
    setError(null);
    setLogStep({ ...buildLogStep({ session: s, values: s, sportName: s.sportName, today: m.today }), planId: weekPartOf(m, s.date).planId, fromDay: s.date });
  };
  const didNot = (s: SessionView) => {
    setFlash(null);
    setError(null);
    if (preview) return setFlash("Vista previa: no se guarda.");
    setAnswered((cur) => [...cur, s.id]);
    const undo = (message: string) => {
      setAnswered((cur) => cur.filter((id) => id !== s.id));
      setError(message);
    };
    startTransition(async () => {
      try {
        const r = await setSessionStatus(s.id, "skipped");
        if (r.error) undo(r.error);
      } catch (e) {
        const x = saveFailure(e);
        if (x.reason === "new_version") window.location.reload();
        else undo(x.message);
      }
    });
    focusDay(s.date);
  };
  const cancelLogStep = useCallback(() => closeLogStep(), [closeLogStep]);
  // Al cerrar la hoja, el foco vuelve al día que se tocó (la hoja se desmonta).
  const closeSheet = useCallback(() => {
    setOpenDay((date) => {
      if (date) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-day="${date}"]`)?.focus());
      return null;
    });
  }, []);

  return (
    <div data-sport={m.theme} className="min-h-dvh bg-page text-ink transition-colors duration-[400ms]">
      {/* La vista previa (datos de ejemplo) no cambia el color de tu pantalla de carga. */}
      {!preview && <RememberTheme theme={m.theme} />}
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col pb-24">
        <header className="flex items-center justify-between gap-3 px-6 pt-12">
          <div className="min-w-0 flex-1">
            {account}
            <p className="text-sm text-muted">{dateLabel}</p>
            <h1 className="mt-0.5 font-display text-[34px] font-extrabold leading-none tracking-[0.5px]">{info.title}</h1>
            {streakLine(now.streak) && <p className="mt-1 text-sm font-semibold">{streakLine(now.streak)}</p>}
          </div>
          {/* El aro es decorativo: los días van aquí en texto. */}
          {now.targetDays > 0 && <span className="sr-only">{`Días entrenados esta semana: ${now.activeDays} de ${now.targetDays}.`}</span>}
          <WeekRing days={now.activeDays} target={now.targetDays} className="h-[92px] w-[80px] shrink-0" />
        </header>

        {/* Primero lo que vienes a hacer (la sesión de hoy y tu semana); después cómo vas y, al final, los avisos
            opcionales. Así el "Lo hice" de la primera sesión se ve al abrir, sin bajar (UX-2). */}
        {m.todaySessions.length === 0 ? (
          <section className="mx-6 mt-4 rounded-[22px] bg-card p-[18px] text-white transition-colors duration-[400ms]">
            <h2 className="font-display text-[26px] font-bold">{m.startsOn ? "Tu semana está lista" : "Hoy descansas"}</h2>
            <p className="mt-1 text-sm text-card-text">
              {m.startsOn
                ? `Esta semana ya no quedan sesiones. Tu plan parte la semana del ${longDateEs(m.startsOn).toLocaleLowerCase("es-CL")}: ese día verás aquí tus sesiones.`
                : m.next ? `Tu próxima sesión: ${m.next.when}, ${m.next.title.toLowerCase()}.` : "No quedan sesiones planificadas esta semana."}
            </p>
          </section>
        ) : (
          m.todaySessions.map((s) => (
            <section key={s.id} className="relative mx-6 mt-4 rounded-[22px] bg-card p-[18px] text-white transition-colors duration-[400ms]">
              <div className="flex items-baseline justify-between">
                <h2 className="font-display text-[26px] font-bold">
                  {/* El botón cubre toda la tarjeta (after); los de registrar van encima, así no quedan anidados. */}
                  <button
                    type="button"
                    data-detail={s.id}
                    onClick={() => setDetailFor(s.id)}
                    aria-haspopup="dialog"
                    aria-describedby={`detail-hint-${s.id}`}
                    className="text-left outline-none after:absolute after:inset-0 after:rounded-[22px] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink active:after:bg-white/10"
                  >
                    {s.title}
                  </button>
                </h2>
                <p className="text-[13px] text-card-sub">{intensityInfo(s.intensity).label}</p>
              </div>
              {s.planBLine && <p className="mt-0.5 text-sm font-semibold text-card-sub">{s.planBLine}</p>}
              <p className="mt-1 text-sm text-card-text">{[sessionStatusText(s), s.slot].filter(Boolean).join(" ")}</p>
              <p id={`detail-hint-${s.id}`} className="mb-3.5 mt-1 text-sm font-semibold text-card-sub">
                {s.guide ? "Ver qué hacer y por qué" : "Ver detalle y por qué"} <span aria-hidden="true">›</span>
              </p>
              {s.status === "pending" ? (
                <div className="relative z-10 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      correcting.current = false;
                      setLogging(s);
                    }}
                    aria-haspopup="dialog"
                    data-log={s.id}
                    className="h-12 flex-1 rounded-[14px] bg-btn text-base font-semibold text-btn-text transition-transform active:scale-[0.97]"
                  >
                    Lo hice
                  </button>
                  <button
                    type="button"
                    data-couldnot={s.id}
                    aria-haspopup={canRelocateToday(m) ? "dialog" : undefined}
                    // Sin otro día posible esta semana no hay nada que elegir: queda como no hecha.
                    onClick={() => {
                      setFlash(null);
                      setError(null);
                      if (canRelocateToday(m)) setCouldNot(s.id);
                      else change(s.id, "skipped");
                    }}
                    className="h-12 flex-1 rounded-[14px] border-[1.5px] border-btn-2 text-base font-semibold text-white transition-transform active:scale-[0.97]"
                  >
                    No pude
                  </button>
                </div>
              ) : (
                <div className="relative z-10 flex gap-2.5">
                  {s.status === "done" && m.cards[s.id] && (
                    <button
                      type="button"
                      onClick={() => setCardFor({ id: s.id, justSaved: false, focus: `[data-card="${s.id}"]` })}
                      aria-haspopup="dialog"
                      data-card={s.id}
                      className="h-11 rounded-[14px] bg-btn px-4 text-sm font-semibold text-btn-text"
                    >
                      Ver resumen
                    </button>
                  )}
                  {s.status === "done" && (
                    <button
                      type="button"
                      onClick={() => {
                        correcting.current = true;
                        setLogging(s);
                      }}
                      aria-haspopup="dialog"
                      data-log={s.id}
                      className="h-11 rounded-[14px] border-[1.5px] border-btn-2 px-4 text-sm font-medium text-white"
                    >
                      Editar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => change(s.id, "pending")}
                    className="h-11 rounded-[14px] border-[1.5px] border-btn-2 px-4 text-sm font-medium text-white"
                  >
                    Deshacer
                  </button>
                </div>
              )}
            </section>
          ))
        )}

        {/* Sin alto propio cuando están vacíos: así no queda un hueco entre la sesión y los días. */}
        <div aria-live="assertive" className="mx-6 text-sm text-buoy">
          {error && <p className="mt-3">{error}</p>}
        </div>
        <div aria-live="polite" className="mx-6 text-sm leading-[1.45]">
          {flash && <p className="mt-3">{flash}</p>}
        </div>

        {planNote && (
          <p className="mx-6 mt-3 text-[14px] leading-[1.45] text-muted">
            <span className="sr-only">Cambio en tu plan: </span>
            {planNote}
          </p>
        )}

        {asking && (
          <section aria-labelledby="asking-title" className="mx-6 mt-4 rounded-[18px] border-[1.5px] border-line bg-white p-4">
            <h2 id="asking-title" className="font-semibold leading-tight">
              ¿La hiciste?
            </h2>
            <p className="mt-0.5 text-[14px] text-muted">
              {`${asking.title}, el ${longDateEs(asking.date).toLocaleLowerCase("es-CL")}. Quedó sin marcar.`}
            </p>
            <div className="mt-3 flex gap-2.5">
              <button
                type="button"
                onClick={() => didIt(asking)}
                aria-haspopup="dialog"
                className="h-11 flex-1 rounded-[14px] bg-btn px-3 text-sm font-semibold text-btn-text"
              >
                Sí, registrarla
              </button>
              <button type="button" onClick={() => didNot(asking)} className="h-11 flex-1 rounded-[14px] border-[1.5px] border-ink px-3 text-sm font-semibold">
                No la hice
              </button>
            </div>
            {unmarked.length > 1 && (
              <p className="mt-2 text-[13px] text-muted">{unmarked.length === 2 ? "Queda 1 más sin marcar." : `Quedan ${unmarked.length - 1} más sin marcar.`}</p>
            )}
          </section>
        )}

        {/* Después de "¿La hiciste?": tu respuesta puede cambiar el cierre. */}
        {m.recap && <WeekRecapCard recap={m.recap} />}

        {previous && (
          <div className="mx-6 mt-3 flex min-h-11 items-center justify-between gap-3 text-[14px]">
            <p className="min-w-0 leading-tight text-muted" aria-live="polite">
              {showPrevious ? previous.summary : ""}
            </p>
            <button
              type="button"
              data-week-toggle
              onClick={() => setShowPrevious((x) => !x)}
              className="inline-flex min-h-11 shrink-0 items-center font-semibold underline underline-offset-4"
            >
              {showPrevious ? "Ver esta semana" : "Ver semana pasada"}
            </button>
          </div>
        )}
        <p id="days-hint" className="sr-only">
          {m.planId !== null ? "Toca un día para ver y editar sus sesiones; desde hoy, también para ajustarlo." : "Toca un día desde hoy para ajustarlo."}
        </p>
        <ol className={`mx-6 ${previous ? "" : "mt-4"} grid grid-cols-7 gap-1.5`} aria-label={showPrevious && previous ? "Días de la semana pasada" : "Días de la semana"} aria-describedby="days-hint">
          {shown.days.map((d) => {
            const cell = `relative flex h-[62px] w-full flex-col items-center justify-center gap-[7px] rounded-[14px] border-[1.5px] transition-colors duration-[400ms] ${
              d.isToday ? "border-ink bg-day-active" : "border-line bg-white"
            }`;
            const content = (
              <>
                <span className="text-xs font-semibold text-muted" aria-hidden="true">
                  {d.letter}
                </span>
                <span className={`size-3.5 rounded-full border-2 ${DOT[d.status]}`} />
                {/* Marca de ajuste: un punto que no depende solo del color (borde oscuro) */}
                {d.adjustment && d.adjustment.choice !== "none" && (
                  <span className="absolute right-1 top-1 size-2 rounded-full border border-[#8a5a00] bg-achievement" aria-hidden="true" />
                )}
                <span className="sr-only">
                  {`${weekdayNameEs(d.date)}: ${DAY_LABEL[d.status]}`}
                  {d.adjustment && d.adjustment.choice !== "none" ? `. Ajuste: ${adjustmentLabel(d.adjustment)}` : ""}
                </span>
              </>
            );
            return (
              <li key={d.date}>
                {canOpen(d) ? (
                  <button
                    type="button"
                    data-day={d.date}
                    onClick={() => setOpenDay(d.date)}
                    className={`${cell} active:scale-[0.96]`}
                    aria-haspopup="dialog"
                    aria-current={d.isToday ? "date" : undefined}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={cell} aria-current={d.isToday ? "date" : undefined}>
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {/* Lo que falta, sin repetir el "1 de 5" que ya está en el aro. */}
        <p className="mx-6 mt-2.5 text-[15px] leading-[1.45] empty:hidden" aria-live="polite">
          {showPrevious && previous ? "" : honestText(m, false)}
        </p>

        {m.nextPiece && (
          <Link href="/progreso" className="mx-6 mt-3 flex items-center gap-3 rounded-[16px] border-[1.5px] border-line bg-white px-3 py-2.5 active:scale-[0.98]">
            <AchievementBull levels={m.nextPiece.levels} only={m.nextPiece.part} className="h-10 w-12 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold leading-tight">
                <span className="font-normal text-muted">Próximo logro: </span>
                {m.nextPiece.title}
              </span>
              <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page ring-1 ring-line">
                <span className="block h-full rounded-full bg-achievement" style={{ width: `${Math.round(m.nextPiece.ratio * 100)}%` }} />
              </span>
              <span className="mt-1 block text-[12px] text-muted">{m.nextPiece.progress}</span>
            </span>
            <span aria-hidden="true" className="text-muted">›</span>
          </Link>
        )}

        <div className="mt-2">
          <MetricCarousel slides={liveSlides} theme={m.theme} />
        </div>

        {notice}

        {preview && <p className="mx-6 mb-8 mt-3 text-center text-xs text-muted">Vista previa con datos de ejemplo.</p>}
      </main>
      {loggingSession && (
        <LogSheet
          key={loggingSession.id}
          session={loggingSession}
          sportName={loggingSession.sportName}
          routeSuggestions={model.routeSuggestions}
          gymSuggestions={model.gymSuggestions}
          gymEnabled={model.gymEnabled}
          preview={Boolean(preview)}
          onPreviewSave={(logged) => setLocalModel((cur) => applyStatus(cur, { id: loggingSession.id, status: "done", logged }))}
          onClose={closeLog}
          onSaved={(result) => {
            // Si fue exigente y bajó lo que viene, el plan nuevo trae otro id (ADR 0036).
            const id = result.sessionId ?? loggingSession.id;
            setLogging(null);
            // Al cerrar la tarjeta, el foco vuelve a "Ver resumen" de esa sesión (o a su botón de registro).
            setCardFor({ id, justSaved: true, celebrate: !correcting.current, focus: `[data-card="${id}"], [data-log="${id}"]` });
          }}
        />
      )}
      {couldNotSession && (
        <CouldNotSheet
          key={couldNotSession.id}
          session={couldNotSession}
          planId={m.planId}
          onSkip={() => {
            const { id, date } = couldNotSession;
            setCouldNot(null);
            change(id, "skipped");
            requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-day="${date}"]`)?.focus());
          }}
          onClose={(message) => {
            const { id, date } = couldNotSession;
            setCouldNot(null);
            if (message) setFlash(message);
            // Al mover, la sesión ya no está hoy: el foco va al día, que siempre está.
            const selector = message ? `[data-day="${date}"]` : `[data-couldnot="${id}"]`;
            requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(selector)?.focus());
          }}
        />
      )}
      {detailSession && (
        <SessionDetailSheet
          key={detailSession.id}
          session={detailSession}
          statusText={sessionStatusText(detailSession)}
          onClose={closeDetail}
          onEdit={
            m.planId !== null || preview
              ? () => {
                  setFlash(null);
                  setEditing({ sessionId: detailSession.id, fromDay: detailSession.date, focus: `[data-detail="${detailSession.id}"]` });
                  setDetailFor(null);
                }
              : undefined
          }
        />
      )}
      {openDayView && (
        <DaySheet
          key={openDayView.date}
          day={{
            date: openDayView.date,
            title: longDateEs(openDayView.date),
            adjustment: openDayView.adjustment,
            canIncludePrevDay: m.days.some((x) => x.editable && x.date < openDayView.date),
            derivedFromLabel: openDayView.derivedFrom ? weekdayNameEs(openDayView.derivedFrom) : undefined,
            editable: openDayView.editable,
            past: openDayView.date < m.today,
            sessions: openPart.sessionsByDay[openDayView.date] ?? [],
          }}
          preview={Boolean(preview)}
          onClose={closeSheet}
          onEditSession={
            m.planId !== null || preview
              ? (id) => {
                  setFlash(null);
                  setEditing({ sessionId: id, fromDay: openDayView.date });
                  setOpenDay(null);
                }
              : undefined
          }
          onShowCard={(id) => {
            const day = openDayView.date;
            setOpenDay(null);
            setCardFor({ id, justSaved: false, focus: `[data-day="${day}"]` });
          }}
          cards={openPart.cards}
          onAddSession={
            (m.planId !== null || preview) && m.userSports.length > 0
              ? (date) => {
                  setFlash(null);
                  setEditing({ addDate: date, fromDay: openDayView.date });
                  setOpenDay(null);
                }
              : undefined
          }
        />
      )}
      {cardFor && openCard && (
        <PostSessionSheet
          key={cardFor.id}
          card={openCard}
          weekText={cardFromLastWeek && previous ? previous.summary : honestText(m)}
          weekHeading={cardFromLastWeek ? "Esa semana" : undefined}
          week={now}
          next={cardFromLastWeek ? null : m.next}
          justSaved={cardFor.justSaved}
          celebrate={cardFor.celebrate ?? false}
          onClose={closeCard}
        />
      )}
      {editing && (editingSession || editing.addDate) && (
        <SessionSheet
          key={editing.sessionId ?? `add-${editing.addDate}`}
          session={editingSession}
          addDate={editing.addDate}
          today={m.today}
          weekStart={editingPart.weekStart}
          planId={editingPart.planId}
          sports={m.userSports}
          sessionsByDay={editingPart.sessionsByDay}
          weekTargetDays={editingPart.weekTargetDays}
          starting={m.starting}
          preview={Boolean(preview)}
          onClose={closeEditing}
          onLog={(step) => {
            // El plan que ves queda fijo: reintentar sobre uno más nuevo podría agregar la sesión dos veces.
            setLogStep({ ...step, planId: editingPart.planId, fromDay: editing.fromDay });
            setEditing(null);
          }}
        />
      )}
      {logStep && (
        <LogSheet
          key={`step-${logStep.session.id}`}
          session={logStep.session}
          sportName={logStep.session.sportName}
          dateLabel={logStep.session.date === m.today ? undefined : longDateEs(logStep.session.date)}
          edit={logStep.request ? { request: logStep.request, planId: logStep.planId } : undefined}
          routeSuggestions={model.routeSuggestions}
          gymSuggestions={model.gymSuggestions}
          gymEnabled={model.gymEnabled}
          preview={Boolean(preview)}
          onPreviewSave={(logged) => {
            const { session, request } = logStep;
            if (!request && session.date === m.today) setLocalModel((cur) => applyStatus(cur, { id: session.id, status: "done", logged }));
            else setFlash("Vista previa: no se guarda.");
          }}
          onClose={cancelLogStep}
          onSaved={(result) => {
            const notices = (result.notices ?? []).join(" ");
            if (result.partial) return closeLogStep([result.partial, notices].filter(Boolean).join(" "));
            if (notices) setFlash(notices);
            const { fromDay, session } = logStep;
            setLogStep(null);
            setCardFor({ id: result.sessionId ?? session.id, justSaved: true, celebrate: session.status !== "done", focus: `[data-day="${fromDay}"]` });
          }}
        />
      )}
      <BottomNav />
    </div>
  );
}

