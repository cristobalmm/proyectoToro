"use client";

import { dominantSport } from "@coach/core";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { BullLogo } from "@/components/brand/BullLogo";
import { CourtProgress } from "@/components/progress/CourtProgress";
import { PoolProgress } from "@/components/progress/PoolProgress";
import type { DayStatus, MockWeek } from "@/lib/mock-week";
import { themeFor, themeInfo } from "@/lib/sport-theme";

type Status = "pending" | "done" | "skipped";

type Props = {
  week: MockWeek;
  dateLabel: string;
  /** Saludo y botón de cerrar sesión (solo con usuario). */
  account?: ReactNode;
};

const DOT: Record<Exclude<DayStatus, "today">, string> = {
  done: "bg-done border-done",
  missed: "bg-white border-buoy",
  planned: "bg-white border-ink",
  rest: "bg-line border-line",
};

const DAY_LABEL: Record<DayStatus, string> = {
  done: "cumplido",
  missed: "no cumplido",
  planned: "planificado",
  rest: "descanso",
  today: "hoy",
};

export function TodayView({ week, dateLabel, account }: Props) {
  const [status, setStatus] = useState<Status>("pending");

  // Registrar la sesión de hoy puede cambiar qué deporte manda: el tema se recalcula en vivo.
  const logs =
    status === "done"
      ? [...week.logs, { date: week.today.date, sportId: week.today.sportId, durationMin: week.today.minutes, source: "manual" as const }]
      : week.logs;
  const theme = themeFor(dominantSport(logs, week.weekStart));
  const info = themeInfo(theme);
  const minutes = logs.reduce((sum, l) => sum + l.durationMin, 0);

  const todayDot =
    status === "done" ? DOT.done : status === "skipped" ? DOT.missed : DOT.planned;

  const note =
    status === "done"
      ? `Registrado. Sumaste ${week.today.minutes} minutos.`
      : status === "skipped"
        ? week.today.afterSkip
        : week.today.where;

  return (
    <div data-sport={theme} className="min-h-dvh bg-page text-ink transition-colors duration-[400ms]">
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col">
        <header className="flex items-end justify-between gap-3 px-6 pt-12">
          {/* El logo es el botón de inicio */}
          <Link
            href="/"
            aria-label="Inicio"
            aria-current="page"
            className="-mb-1 -ml-1 shrink-0 rounded-xl p-1 text-ink focus-visible:ring-2 focus-visible:ring-ink"
          >
            <BullLogo size={44} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">{dateLabel}</p>
            <h1 className="mt-0.5 font-display text-[34px] font-extrabold leading-none tracking-[0.5px]">
              {info.title}
            </h1>
          </div>
          {account}
        </header>

        <section className="mx-6 mt-5" aria-label="Avance de la semana">
          {info.progress === "court" ? (
            <CourtProgress minutes={minutes} goal={week.goal} />
          ) : (
            <PoolProgress minutes={minutes} goal={week.goal} />
          )}
        </section>

        <p className="mx-7 mt-3.5 min-h-11 text-[15px] leading-[1.45]" aria-live="polite">
          {week.honest[status]}
        </p>

        <ol className="mx-6 mt-4 grid grid-cols-7 gap-1.5" aria-label="Días de la semana">
          {week.days.map((d, i) => {
            const isToday = d.status === "today";
            const dot = d.status === "today" ? todayDot : DOT[d.status];
            return (
              <li
                key={i}
                className={`flex h-[62px] flex-col items-center justify-center gap-[7px] rounded-[14px] border-[1.5px] transition-colors duration-[400ms] ${
                  isToday ? "border-ink bg-day-active" : "border-line bg-white"
                }`}
              >
                <span className="text-xs font-semibold text-muted">{d.letter}</span>
                <span className={`size-3.5 rounded-full border-2 ${dot}`} />
                <span className="sr-only">{DAY_LABEL[d.status]}</span>
              </li>
            );
          })}
        </ol>

        <section className="mx-6 mt-4 rounded-[22px] bg-card p-[18px] text-white transition-colors duration-[400ms]">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-[26px] font-bold">{week.today.title}</h2>
            <p className="text-[13px] text-card-sub">{week.today.intensity}</p>
          </div>
          <p className="mb-3.5 mt-1 text-sm text-card-text">{note}</p>

          {status === "pending" ? (
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setStatus("done")}
                className="h-12 flex-1 rounded-[14px] bg-btn text-base font-semibold text-btn-text transition-transform active:scale-[0.97]"
              >
                Lo hice
              </button>
              <button
                type="button"
                onClick={() => setStatus("skipped")}
                className="h-12 flex-1 rounded-[14px] border-[1.5px] border-btn-2 text-base font-semibold text-white transition-transform active:scale-[0.97]"
              >
                No pude
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setStatus("pending")}
              className="h-11 rounded-[14px] border-[1.5px] border-btn-2 px-4 text-sm font-medium text-white"
            >
              Deshacer
            </button>
          )}
        </section>

        <p className="mx-6 mb-8 mt-6 text-center text-xs text-muted">Vista previa con datos de ejemplo.</p>
      </main>
    </div>
  );
}
