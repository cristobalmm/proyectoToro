"use client";

import { RememberTheme } from "@/components/brand/RememberTheme";
import type { PersonalRecords, ProgressOverview, WeekProgress } from "@coach/core";
import { useState } from "react";
import { BottomNav } from "@/components/nav/BottomNav";
import type { AchievementsView } from "@/lib/achievements-text";
import type { SportTheme } from "@/lib/sport-theme";

type Props = {
  theme: SportTheme;
  headline: string;
  weeks: WeekProgress[];
  summary: ProgressOverview;
  streak: number;
  records: PersonalRecords;
  /** Logros (fase 3a): por conseguir, conseguidos y récords personales. */
  achievements: AchievementsView;
  /** Meta actual de días por semana (la de "Arma tu semana"). */
  targetDays: number;
  /** Meta de la primera semana, si partiste a mitad y se ve en el gráfico (ADR 0029). */
  firstWeekTarget?: number | null;
  sportNames: Record<string, string>;
  preview?: boolean;
};

const CHART_H = 150;
/** "26/10": cabe bajo cada columna sin cortarse. */
const tinyDate = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)).replace(".", "");

// Natación: azulejos con corchera. Colores con contraste ≥ 3:1 sobre los azulejos (WCAG 1.4.11).
const BAR_MET = "#17708f";
const BAR_NOT_MET = "#4691ab";
// Otros temas: tarjeta blanca con los colores del deporte (`--done` y `--btn-2`, ambos ≥ 3:1 sobre fondo claro);
// las semanas cumplidas además llevan la boya amarilla, así que el color no es la única señal.

const days = (n: number) => (n === 1 ? "1 día" : `${n} días`);

export function ProgressView({ theme, headline, weeks, summary, streak, records, achievements, targetDays, firstWeekTarget = null, sportNames, preview = false }: Props) {
  const [selected, setSelected] = useState(weeks.length - 1);
  // Escala fija (7 días + un poco de aire para la boya): una semana completa siempre se ve igual de alta.
  const MAX_DAYS = 7.5;
  const yOf = (d: number) => CHART_H - (d / MAX_DAYS) * CHART_H;
  const lineDays = Math.min(7, Math.max(1, targetDays));
  const sel = weeks[selected]!;
  const pool = theme === "swimming";
  // En natación --ink y --muted son los mismos azules de los azulejos.
  const ink = "text-ink";
  const muted = "text-muted";

  return (
    <div data-sport={theme} className="min-h-dvh bg-page text-ink">
      {!preview && <RememberTheme theme={theme} />}
      <main className="mx-auto max-w-[430px] pb-28">
        <header className="px-6 pt-12">
          <h1 className="font-display text-[34px] font-extrabold leading-none">Progreso</h1>
          <p className="mt-2.5 text-[15px] leading-[1.45]">{headline}</p>
        </header>

        {/* Días entrenados por semana (misma definición que Constancia en Hoy): columnas de agua en natación,
            columnas con los colores del deporte en los demás temas */}
        <section
          className={`mx-6 mt-5 rounded-[24px] border-[5px] px-3.5 pb-3 pt-4 ${
            pool ? "surface-tiles border-white shadow-[0_0_0_1.5px_#cfe0e4]" : "border-day-active bg-white shadow-[0_0_0_1.5px_var(--line)]"
          }`}
          aria-labelledby="weeks-title"
          aria-describedby="weeks-note"
        >
          <div className={`flex items-baseline justify-between ${ink}`}>
            <h2 id="weeks-title" className="text-[15px] font-semibold">Días entrenados por semana</h2>
            <p className="font-display text-[26px] font-extrabold">
              {sel.activeDays} de {sel.target}
              <span className="sr-only"> días entrenados</span>
            </p>
          </div>
          <p className={`text-right text-[13px] ${muted}`}>
            {sel.inProgress ? "Esta semana, en curso" : `Semana del ${shortDate(sel.weekStart)}`} · {sel.minutes} min
          </p>
          <div className="relative mt-2" style={{ height: CHART_H }}>
            {/* Meta de días: corchera en la piscina; línea punteada en los demás temas */}
            {pool ? (
              <div className="pointer-events-none absolute inset-x-0 z-[1] flex h-2 gap-0.5" style={{ top: yOf(lineDays) - 4 }} aria-hidden="true">
                {Array.from({ length: 16 }, (_, i) => (
                  <span key={i} className={`flex-1 rounded-full ${i % 4 === 0 ? "bg-buoy" : "bg-white"}`} />
                ))}
              </div>
            ) : (
              // Halo blanco bajo la línea: se sigue viendo al cruzar las columnas del mismo color que la tinta.
              <div className="pointer-events-none absolute inset-x-0 z-[1] h-1.5 bg-white/90" style={{ top: yOf(lineDays) - 3 }} aria-hidden="true">
                <div className="mt-[1px] border-t-[3px] border-dashed border-ink" />
              </div>
            )}
            <div className="absolute inset-0 grid items-end gap-2" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
              {weeks.map((w, i) => (
                <button
                  key={w.weekStart}
                  type="button"
                  onClick={() => setSelected(i)}
                  aria-label={`${w.inProgress ? "Esta semana" : `Semana del ${shortDate(w.weekStart)}`}: ${w.activeDays} de ${days(w.target)} entrenados, ${w.minutes} minutos, ${w.met ? "meta cumplida" : w.inProgress ? "en curso" : w.beforeStart ? "antes de empezar" : "meta no cumplida"}`}
                  aria-pressed={i === selected}
                  className={`relative flex h-full items-end rounded-[10px] ${i === selected ? `outline outline-2 outline-offset-2 ${pool ? "outline-[#0b3a53]" : "outline-ink"}` : ""}`}
                >
                  <span
                    className="relative block w-full rounded-t-[10px] rounded-b-[4px] transition-[height] duration-500 motion-reduce:transition-none"
                    style={{ height: Math.max(6, (w.activeDays / MAX_DAYS) * CHART_H), backgroundColor: pool ? (w.met ? BAR_MET : BAR_NOT_MET) : w.met ? "var(--done)" : "var(--btn-2)" }}
                  >
                    {/* Marca que no depende del color: boya amarilla en las semanas cumplidas */}
                    {w.met && (
                      <span
                        className={`absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 bg-achievement ${
                          pool ? "border-[#c98f12]" : "z-[2] border-ink ring-2 ring-white"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className={`mt-1.5 grid gap-2 text-center text-[11px] ${muted}`} style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }} aria-hidden="true">
            {weeks.map((w) => (
              <span key={w.weekStart}>{w.inProgress ? "Actual" : tinyDate(w.weekStart)}</span>
            ))}
          </div>
          <p id="weeks-note" className={`mt-2 text-[12px] leading-[1.4] ${muted}`}>
            La línea marca tu meta actual ({days(targetDays)}). Las semanas pasadas también se miden con esa meta, aunque
            antes tuvieras otra.
            {firstWeekTarget !== null &&
              ` Partiste con la primera semana ya empezada: para tu racha y tus logros, su meta es de ${days(firstWeekTarget)}.`}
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
        <AchievementsSection a={achievements} />
        {preview && <p className="mx-6 mt-6 text-center text-xs text-muted">Vista previa con datos de ejemplo.</p>}
      </main>
      <BottomNav />
    </div>
  );
}

/** Cuántos logros conseguidos se ven antes de "Ver todos". */
const EARNED_SHOWN = 5;

function AchievementsSection({ a }: { a: AchievementsView }) {
  const earnedFirst = a.earned.slice(0, EARNED_SHOWN);
  const earnedRest = a.earned.slice(EARNED_SHOWN);
  const item = (e: AchievementsView["earned"][number]) => (
    <li key={e.key} className="flex items-center gap-3 border-b border-line py-2.5">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-[#c98f12] bg-achievement text-sm">
        ★
      </span>
      <span className="min-w-0 flex-1 text-[15px]">{e.title}</span>
      <span className="shrink-0 text-[13px] text-muted">{e.date}</span>
    </li>
  );
  return (
    <section className="mx-6 mt-6" aria-labelledby="achievements-title">
      <h2 id="achievements-title" className="text-[15px] font-semibold">
        Logros
      </h2>
      {a.partial && (
        <p className="mt-1 text-[13px] text-muted">
          Tu historial es muy largo para cargarlo entero: por ahora solo mostramos tu racha actual y lo que te falta para la
          siguiente, no tus logros conseguidos, acumulados ni récords.
        </p>
      )}

      {a.gymMissing && (
        <p className="mt-1 text-[13px] text-muted">No pudimos cargar tus ejercicios del gimnasio: por ahora faltan esos récords.</p>
      )}

      {a.next.length > 0 && (
        <>
          <h3 className="mt-3 text-[13px] font-semibold text-muted">Por conseguir</h3>
          <ul className="mt-1">
            {a.next.map((x) => (
              <li key={x.key} className="border-b border-line py-2.5">
                <p className="text-[15px] font-semibold">{x.title}</p>
                <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-white ring-1 ring-line">
                  <div className="h-full rounded-full bg-achievement" style={{ width: `${Math.round(x.ratio * 100)}%` }} />
                </div>
                <p className="mt-1 text-[13px] text-muted">{x.progress}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      {!a.partial && <h3 className="mt-4 text-[13px] font-semibold text-muted">Conseguidos</h3>}
      {a.partial ? null : a.earned.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Aparecen aquí cuando los consigas.</p>
      ) : (
        <>
          <ul className="mt-1">{earnedFirst.map(item)}</ul>
          {earnedRest.length > 0 && (
            <details className="mt-1">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold">
                {earnedRest.length === 1 ? "Ver 1 más" : `Ver los otros ${earnedRest.length}`}
              </summary>
              <ul>{earnedRest.map(item)}</ul>
            </details>
          )}
        </>
      )}

      {a.records.length > 0 && (
        <>
          <h3 className="mt-4 text-[13px] font-semibold text-muted">Récords personales</h3>
          <dl className="mt-1">
            {a.records.map((r) => (
              <div key={r.key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 border-b border-line py-2.5">
                <dt className="min-w-0 text-[15px]">{r.title}</dt>
                <dd className="font-display text-[22px] font-bold">{r.value}</dd>
                <dd className="col-span-2 text-[13px] text-muted">{r.detail}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
