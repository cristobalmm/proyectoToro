"use client";

import { useState } from "react";
import { AchievementBull } from "@/components/brand/AchievementBull";
import type { BullView } from "@/lib/bull-text";

/** Tu toro: los logros como piezas que suben de nivel (UX-3, ADR 0030). Al abrir se ve la que está más cerca de subir. */
export function BullSection({ bull }: { bull: BullView }) {
  const [selected, setSelected] = useState(bull.closest ?? bull.parts[0]?.part);
  const part = bull.parts.find((p) => p.part === selected) ?? bull.parts[0];
  return (
    <section className="mx-6 mt-5 rounded-[24px] border-[1.5px] border-line bg-white px-4 pb-4 pt-4" aria-labelledby="bull-title">
      <h2 id="bull-title" className="font-display text-[26px] font-extrabold leading-none">Tu toro</h2>
      <p className="mt-1.5 text-[14px] text-muted">{bull.summary}</p>
      <AchievementBull levels={bull.levels} className="mx-auto mt-3 h-[210px] w-full" />

      {part && (
        <>
          <div className={`mt-3 grid gap-1.5 ${bull.parts.length > 5 ? "grid-cols-4" : "auto-cols-fr grid-flow-col"}`} role="group" aria-label="Piezas de tu toro">
            {bull.parts.map((p) => (
              <button
                key={p.part}
                type="button"
                onClick={() => setSelected(p.part)}
                aria-pressed={p.part === part.part}
                aria-label={`${p.name}: nivel ${p.level} de ${p.max}`}
                className={`flex min-w-0 flex-col items-center gap-1 rounded-[14px] border-[1.5px] px-1 py-2 active:scale-[0.96] ${
                  p.part === part.part ? "border-ink bg-day-active" : "border-line bg-white"
                }`}
              >
                <AchievementBull levels={bull.levels} only={p.part} className="h-8 w-full" />
                <span className="text-[12px] font-semibold tabular-nums">
                  {p.level}/{p.max}
                </span>
              </button>
            ))}
          </div>

          <div className="mt-3.5" aria-live="polite">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[16px] font-semibold">{part.name}</h3>
              <p className="shrink-0 text-[13px] text-muted">
                {bull.closestStarted && part.part === bull.closest ? "Lo más cerca de subir" : `Nivel ${part.level} de ${part.max}`}
              </p>
            </div>
            <p className="mt-0.5 text-[13px] leading-[1.4] text-muted">{part.rule}</p>
            {part.next ? (
              <>
                <p className="mt-2.5 text-[15px]">
                  Próximo: <span className="font-semibold">{part.next.title}</span>
                </p>
                <div aria-hidden="true" className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-page ring-1 ring-line">
                  <div className="h-full rounded-full bg-achievement" style={{ width: `${Math.round(part.next.ratio * 100)}%` }} />
                </div>
                <p className="mt-1 text-[13px] text-muted">{part.next.progress}</p>
              </>
            ) : (
              <p className="mt-2.5 text-[15px] font-semibold">Completa: ganaste todos sus niveles.</p>
            )}
            {part.earned.length > 0 && (
              // key: al cambiar de pieza la lista vuelve a quedar plegada.
              <details key={part.part} className="mt-1.5">
                <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold">
                  {part.earned.length === 1 ? "Ver lo que ganaste" : `Ver los ${part.earned.length} que ganaste`}
                </summary>
                <ul>
                  {part.earned.map((e) => (
                    <li key={e.key} className="flex items-baseline justify-between gap-3 border-t border-line py-2 text-[14px]">
                      <span className="min-w-0">{e.title}</span>
                      <span className="shrink-0 text-[13px] text-muted">{e.date}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
      {bull.locked && <p className="mt-3 border-t border-line pt-3 text-[13px] leading-[1.4] text-muted">{bull.locked}</p>}
    </section>
  );
}
