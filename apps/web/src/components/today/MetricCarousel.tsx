"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SportProgress } from "@/components/progress/SportProgress";
import type { MetricSlide } from "@/lib/plan/metric-slide-type";
import { themeInfo, type SportTheme } from "@/lib/sport-theme";

type Props = { slides: MetricSlide[]; theme: SportTheme };

/**
 * Carrusel de las tres métricas (ADR 0016) DENTRO del dibujo del deporte (piscina, cancha, cerro, pista…).
 * - Se desliza con el dedo (scroll-snap); nunca rota solo (WCAG 2.2.2).
 * - Puntos para ir a cada lámina; cada lámina tiene un (i) que abre su explicación.
 * - Patrón de carrusel accesible: región con descripción "carrusel" y láminas como grupos "1 de 3".
 */
export function MetricCarousel({ slides, theme }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [info, setInfo] = useState<MetricSlide | null>(null);
  const [announced, setAnnounced] = useState("");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const s = slides[active];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- patrón anterior a Next 16 (ADR 0033)
    if (s) setAnnounced(`Lámina ${active + 1} de ${slides.length}: ${s.name}. ${s.description}`);
    // Solo cuando cambia la lámina activa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // La lámina activa es la más visible.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting && e.intersectionRatio >= 0.6) setActive(Number((e.target as HTMLElement).dataset.index));
      },
      { root: el, threshold: [0.6] },
    );
    el.querySelectorAll("[data-index]").forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [slides.length]);

  const goTo = (i: number) => {
    const el = track.current?.querySelector<HTMLElement>(`[data-index="${i}"]`);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", inline: "start", block: "nearest" });
  };

  return (
    <section aria-roledescription="carrusel" aria-label="Métricas de la semana" className="mt-3">
      <div
        ref={track}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div
            key={s.key}
            data-index={i}
            role="group"
            aria-roledescription="lámina"
            aria-label={`${i + 1} de ${slides.length}: ${s.name}`}
            className="relative w-full shrink-0 snap-center"
          >
            <SportProgress theme={theme} slide={s} />
            <button
              type="button"
              onClick={() => setInfo(s)}
              aria-haspopup="dialog"
              aria-label={`Qué es y cómo se calcula: ${s.name}`}
              className={`absolute right-2 top-1 flex size-11 items-center justify-center rounded-full ${themeInfo(theme).onDrawing}`}
            >
              <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full border-2 border-current text-[13px] font-bold">
                i
              </span>
            </button>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex items-center justify-center gap-1">
        {slides.map((s, i) => (
          <button
            key={s.key}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Lámina ${i + 1} de ${slides.length}: ${s.name}`}
            aria-current={i === active ? "true" : undefined}
            className="flex h-11 min-w-11 items-center justify-center"
          >
            <span
              aria-hidden="true"
              className={`block h-2 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none ${
                i === active ? "w-6 bg-ink" : "w-2 bg-line"
              }`}
            />
          </button>
        ))}
        {/* Se anuncia solo el cambio de lámina (no cada actualización del contenido). */}
        <span className="sr-only" aria-live="polite">
          {announced}
        </span>
      </div>

      {info && <MetricInfo key={info.key} slide={info} onClose={() => setInfo(null)} />}
    </section>
  );
}

/** El (i): qué es la métrica, cómo se calcula y sus límites. */
function MetricInfo({ slide, onClose }: { slide: MetricSlide; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Cerrar con close(): el navegador devuelve el foco al (i) que lo abrió.
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby={titleId}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="mx-auto max-h-[85dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id={titleId} className="font-display text-[30px] font-extrabold leading-none">
          {slide.name}
        </h2>
        <p className="mt-3 text-[15px] leading-[1.5]">{slide.info.what}</p>
        <h3 className="mt-5 text-sm font-semibold">Cómo se calcula</h3>
        <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-[15px] leading-[1.45] text-muted">
          {slide.info.how.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <h3 className="mt-5 text-sm font-semibold">Límites</h3>
        <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-[15px] leading-[1.45] text-muted">
          {slide.info.limits.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <form method="dialog" className="mt-6">
          <button className="h-[52px] w-full rounded-2xl bg-btn font-semibold text-btn-text">Entendido</button>
        </form>
      </div>
    </dialog>
  );
}
