"use client";

import type { PersonalRecords, ProgressOverview, WeekProgress } from "@coach/core";
import { useState } from "react";
import { BottomNav } from "@/components/nav/BottomNav";
import type { SportTheme } from "@/lib/sport-theme";

type Props = {
  theme: SportTheme;
  headline: string;
  weeks: WeekProgress[];
  summary: ProgressOverview;
  streak: number;
  records: PersonalRecords;
  /** Meta actual de días por semana (la de "Arma tu semana"). */
  targetDays: number;
  sportNames: Record<string, string>;
  preview?: boolean;
};

const CHART_H = 150;
/** "26/10": cabe bajo cada columna sin cortarse. */
const tinyDate = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)).replace(".", "");

// Colores con contraste ≥ 3:1 sobre los azulejos (WCAG 1.4.11).
const BAR_MET = "#17708f";
const BAR_NOT_MET = "#4691ab";

const days = (n: number) => (n === 1 ? "1 día" : `${n} días`);

export function ProgressView({ theme, headline, weeks, summary, streak, records, targetDays, sportNames, preview = false }: Props) {
  const [selected, setSelected] = useState(weeks.length - 1);
  // Escala fija (7 días + un poco de aire para la boya): una semana completa siempre se ve igual de alta.
  const MAX_DAYS = 7.5;
  const yOf = (d: number) => CHART_H - (d / MAX_DAYS) * CHART_H;
  const lineDays = Math.min(7, Math.max(1, targetDays));
  const sel = weeks[selected]!;

  return (
    <div data-sport={theme} className="min-h-dvh bg-page text-ink">
      <main className="mx-auto max-w-[430px] pb-28">
        <header className="px-6 pt-12">
          <h1 className="font-display text-[34px] font-extrabold leading-none">Progreso</h1>
          <p className="mt-2.5 text-[15px] leading-[1.45]">{headline}</p>
        </header>

        {/* Días entrenados por semana: columnas de agua (misma definición que Constancia en Hoy) */}
        <section
          className="surface-tiles mx-6 mt-5 rounded-[24px] border-[5px] border-white px-3.5 pb-3 pt-4 shadow-[0_0_0_1.5px_#cfe0e4]"
          aria-labelledby="weeks-title"
          aria-describedby="weeks-note"
        >
          <div className="flex items-baseline justify-between text-[#0b3a53]">
            <h2 id="weeks-title" className="text-[15px] font-semibold">Días entrenados por semana</h2>
            <p className="font-display text-[26px] font-extrabold">
              {sel.activeDays} de {sel.target}
              <span className="sr-only"> días entrenados</span>
            </p>
          </div>
          <p className="text-right text-[13px] text-[#3e6578]">
            {sel.inProgress ? "Esta semana, en curso" : `Semana del ${shortDate(sel.weekStart)}`} · {sel.minutes} min
          </p>
          <div className="relative mt-2" style={{ height: CHART_H }}>
            {/* Corchera = meta de días */}
            <div className="pointer-events-none absolute inset-x-0 z-[1] flex h-2 gap-0.5" style={{ top: yOf(lineDays) - 4 }} aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => (
                <span key={i} className={`flex-1 rounded-full ${i % 4 === 0 ? "bg-buoy" : "bg-white"}`} />
              ))}
            </div>
            <div className="absolute inset-0 grid items-end gap-2" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
              {weeks.map((w, i) => (
                <button
                  key={w.weekStart}
                  type="button"
                  onClick={() => setSelected(i)}
                  aria-label={`${w.inProgress ? "Esta semana" : `Semana del ${shortDate(w.weekStart)}`}: ${w.activeDays} de ${days(w.target)} entrenados, ${w.minutes} minutos, ${w.met ? "meta cumplida" : w.inProgress ? "en curso" : w.beforeStart ? "antes de empezar" : "meta no cumplida"}`}
                  aria-pressed={i === selected}
                  className={`relative flex h-full items-end rounded-[10px] ${i === selected ? "outline outline-2 outline-offset-2 outline-[#0b3a53]" : ""}`}
                >
                  <span
                    className="relative block w-full rounded-t-[10px] rounded-b-[4px] transition-[height] duration-500 motion-reduce:transition-none"
                    style={{ height: Math.max(6, (w.activeDays / MAX_DAYS) * CHART_H), backgroundColor: w.met ? BAR_MET : BAR_NOT_MET }}
                  >
                    {/* Marca que no depende del color: boya amarilla en las semanas cumplidas */}
                    {w.met && <span className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 border-[#c98f12] bg-achievement" aria-hidden="true" />}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="mt-1.5 grid gap-2 text-center text-[11px] text-[#3e6578]" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }} aria-hidden="true">
            {weeks.map((w) => (
              <span key={w.weekStart}>{w.inProgress ? "Actual" : tinyDate(w.weekStart)}</span>
            ))}
          </div>
          <p id="weeks-note" className="mt-2 text-[12px] leading-[1.4] text-[#3e6578]">
            La línea marca tu meta actual ({days(targetDays)}). Las semanas pasadas también se miden con esa meta, aunque
            antes tuvieras otra.
          </p>
        </section>

        {/* Semanas cumplidas: boyas */}
        <section className="mx-6 mt-6" aria-labelledby="streak-title">
          <div className="flex items-baseline justify-between">
            <h2 id="streak-title" className="text-[15px] font-semibold">Semanas cumplidas</h2>
            <p className="text-[13px] text-muted">
              {summary.metCount} de {summary.completedWeeks}, racha de {streak} {streak === 1 ? "semana" : "semanas"}
            </p>
          </div>
          <div className="mt-2.5 flex gap-1.5" aria-hidden="true">
            {weeks.map((w) => (
              <span
                key={w.weekStart}
                className={`h-[18px] flex-1 rounded-full border-2 ${
                  w.met
                    ? "border-[#c98f12] bg-achievement"
                    : w.inProgress || w.beforeStart
                      ? "border-dashed border-line bg-transparent"
                      : "border-line bg-white"
                }`}
              />
            ))}
          </div>
        </section>

        {/* Marcas */}
        <section className="mx-6 mt-6" aria-labelledby="records-title">
          <h2 id="records-title" className="mb-1 text-[15px] font-semibold">Tus marcas</h2>
          {records.totalMinutes === 0 ? (
            <p className="text-sm text-muted">Aparecen cuando registres tu primera sesión.</p>
          ) : (
            <dl>
              {records.longestBySport.map((r) => (
                <div key={r.sportId} className="flex items-center justify-between border-b border-line py-2.5">
                  <dt className="text-[15px]">Sesión más larga de {(sportNames[r.sportId] ?? r.sportId).toLowerCase()}</dt>
                  <dd className="font-display text-[22px] font-bold">{r.durationMin} min</dd>
                </div>
              ))}
              {records.bestWeek && (
                <div className="flex items-center justify-between border-b border-line py-2.5">
                  <dt className="text-[15px]">Semana más activa</dt>
                  <dd className="font-display text-[22px] font-bold">{records.bestWeek.minutes} min</dd>
                </div>
              )}
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[15px]">Total registrado</dt>
                <dd className="font-display text-[22px] font-bold">{records.totalMinutes} min</dd>
              </div>
            </dl>
          )}
        </section>
        {preview && <p className="mx-6 mt-6 text-center text-xs text-muted">Vista previa con datos de ejemplo.</p>}
      </main>
      <BottomNav />
    </div>
  );
}
