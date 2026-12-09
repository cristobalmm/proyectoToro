"use client";

import { useCallback, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { setSessionStatus, type CheckinStatus } from "@/app/actions/checkin";
import { BottomNav } from "@/components/nav/BottomNav";
import { longDateEs, weekdayNameEs } from "@/lib/plan/dates";
import { adjustmentLabel } from "@/lib/plan/day-adjust";
import { loggedSummary } from "@/lib/plan/log-input";
import { applyStatus } from "@/lib/plan/apply-status";
import { DaySheet } from "./DaySheet";
import { MetricCarousel } from "./MetricCarousel";
import { LogSheet } from "./LogSheet";
import { consistencyNow, honestText, type DayStatus, type TodayModel } from "@/lib/plan/today-model";
import { consistencySlide } from "@/lib/plan/metric-slides";
import { themeInfo } from "@/lib/sport-theme";

type Props = {
  model: TodayModel;
  dateLabel: string;
  /** Saludo, Ajustes y Salir (solo con usuario). */
  account?: ReactNode;
  /** Vista previa sin Supabase: los toques cambian solo la pantalla. */
  preview?: boolean;
  /** Tarjeta "Toca pesarte" (solo cuando corresponde). */
  notice?: ReactNode;
  /** Por qué cambió el plan hoy (adaptación diaria), si cambió. */
  planNote?: string | null;
};

const DOT: Record<DayStatus, string> = {
  done: "bg-done border-done",
  missed: "bg-white border-buoy",
  planned: "bg-white border-ink",
  rest: "bg-line border-line",
};
const INTENSITY_LABEL = { easy: "Suave", moderate: "Moderado", hard: "Intenso" } as const;
const DAY_LABEL: Record<DayStatus, string> = {
  done: "cumplido",
  missed: "no cumplido",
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
  const liveSlides = [consistencySlide(now, now.streak), ...m.slides.slice(1)];
  const info = themeInfo(m.theme);

  const change = (id: string, status: CheckinStatus) => {
    setError(null);
    if (preview) {
      setLocalModel((cur) => applyStatus(cur, { id, status }));
      return;
    }
    startTransition(async () => {
      addOptimistic({ id, status });
      const result = await setSessionStatus(id, status);
      if (result.error) setError(result.error);
    });
  };

  // Hoja "Registrar sesión": al cerrarla, el foco vuelve al botón que la abrió.
  const [logging, setLogging] = useState<string | null>(null);
  const loggingSession = m.todaySessions.find((s) => s.id === logging) ?? null;
  const closeLog = useCallback(() => {
    setLogging((id) => {
      if (id) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-log="${id}"]`)?.focus());
      return null;
    });
  }, []);

  const [openDay, setOpenDay] = useState<string | null>(null);
  const openDayView = m.days.find((d) => d.date === openDay && d.editable) ?? null;
  // Al cerrar la hoja, el foco vuelve al día que se tocó (la hoja se desmonta).
  const closeSheet = useCallback(() => {
    setOpenDay((date) => {
      if (date) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-day="${date}"]`)?.focus());
      return null;
    });
  }, []);

  return (
    <div data-sport={m.theme} className="min-h-dvh bg-page text-ink transition-colors duration-[400ms]">
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col pb-24">
        <header className="flex items-end justify-between gap-3 px-6 pt-12">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">{dateLabel}</p>
            <h1 className="mt-0.5 font-display text-[34px] font-extrabold leading-none tracking-[0.5px]">{info.title}</h1>
          </div>
          {account}
        </header>

        <div className="-mt-1">
          <MetricCarousel slides={liveSlides} theme={info.progress === "court" ? "tennis" : "swimming"} />
        </div>

        <p className="mx-7 mt-3.5 min-h-11 text-[15px] leading-[1.45]" aria-live="polite">
          {honestText(m)}
        </p>

        {planNote && (
          <p className="mx-6 mt-3 text-[14px] leading-[1.45] text-muted">
            <span className="sr-only">Cambio en tu plan: </span>
            {planNote}
          </p>
        )}

        {notice}

        <p id="days-hint" className="sr-only">Toca un día desde hoy para ajustarlo.</p>
        <ol className="mx-6 mt-4 grid grid-cols-7 gap-1.5" aria-label="Días de la semana" aria-describedby="days-hint">
          {m.days.map((d) => {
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
                {d.editable ? (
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

        {m.todaySessions.length === 0 ? (
          <section className="mx-6 mt-4 rounded-[22px] bg-card p-[18px] text-white transition-colors duration-[400ms]">
            <h2 className="font-display text-[26px] font-bold">Hoy descansas</h2>
            <p className="mt-1 text-sm text-card-text">
              {m.next ? `Tu próxima sesión: ${m.next.when}, ${m.next.title.toLowerCase()}.` : "No quedan sesiones planificadas esta semana."}
            </p>
          </section>
        ) : (
          m.todaySessions.map((s) => (
            <section key={s.id} className="mx-6 mt-4 rounded-[22px] bg-card p-[18px] text-white transition-colors duration-[400ms]">
              <div className="flex items-baseline justify-between">
                <h2 className="font-display text-[26px] font-bold">{s.title}</h2>
                <p className="text-[13px] text-card-sub">{INTENSITY_LABEL[s.intensity]}</p>
              </div>
              <p className="mb-3.5 mt-1 text-sm text-card-text">
                {s.status === "done"
                  ? `Registrado: ${loggedSummary(s.logged ?? { durationMin: s.durationMin })}.`
                  : s.status === "skipped"
                    ? "Quedó como no hecha."
                    : "Planificada para hoy."}
              </p>
              {s.status === "pending" ? (
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLogging(s.id)}
                    aria-haspopup="dialog"
                    data-log={s.id}
                    className="h-12 flex-1 rounded-[14px] bg-btn text-base font-semibold text-btn-text transition-transform active:scale-[0.97]"
                  >
                    Lo hice
                  </button>
                  <button
                    type="button"
                    onClick={() => change(s.id, "skipped")}
                    className="h-12 flex-1 rounded-[14px] border-[1.5px] border-btn-2 text-base font-semibold text-white transition-transform active:scale-[0.97]"
                  >
                    No pude
                  </button>
                </div>
              ) : (
                <div className="flex gap-2.5">
                  {s.status === "done" && (
                    <button
                      type="button"
                      onClick={() => setLogging(s.id)}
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

        <div aria-live="assertive" className="mx-6 mt-3 min-h-5 text-sm text-buoy">
          {error}
        </div>
        {preview && <p className="mx-6 mb-8 mt-3 text-center text-xs text-muted">Vista previa con datos de ejemplo.</p>}
      </main>
      {loggingSession && (
        <LogSheet
          key={loggingSession.id}
          session={loggingSession}
          sportName={loggingSession.sportName}
          preview={Boolean(preview)}
          onPreviewSave={(logged) => setLocalModel((cur) => applyStatus(cur, { id: loggingSession.id, status: "done", logged }))}
          onClose={closeLog}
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
          }}
          preview={Boolean(preview)}
          onClose={closeSheet}
        />
      )}
      <BottomNav />
    </div>
  );
}

