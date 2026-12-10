import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand/Wordmark";
import type { MetricSlide } from "@/lib/plan/metric-slide-type";

export type ProgressSlide = Pick<
  MetricSlide,
  "ratio" | "value" | "label" | "mark" | "description"
>;

export type FrameTone = {
  /** Fondo con textura (clase de globals.css). */
  surface: string;
  /** Borde y anillo del marco. */
  border: string;
  /** Texto sobre el dibujo: claro sobre fondos oscuros, oscuro sobre la tierra del cerro. */
  text: string;
  sub: string;
  wordmark: { color: string; lens: string; hole: string };
};

/**
 * Marco común de los dibujos de los deportes nuevos (ADR 0019 §5), con el mismo orden que la cancha de tenis:
 * marca arriba, dibujo en la franja del medio (44–154 px) y número abajo, para que nada quede tapado.
 */
export function ProgressFrame({
  slide,
  tone,
  children,
}: {
  slide: ProgressSlide;
  tone: FrameTone;
  children: ReactNode;
}) {
  return (
    <div
      className={`${tone.surface} relative h-[290px] overflow-hidden rounded-[28px] border-[6px] ${tone.border}`}
      role="img"
      aria-label={slide.description}
    >
      <Wordmark
        decorative
        tone={tone.wordmark}
        className="absolute left-3.5 top-2.5"
      />
      <div
        className="absolute inset-x-0 top-[44px] h-[110px]"
        aria-hidden="true"
      >
        {children}
      </div>
      <div
        className={`absolute bottom-[18px] left-5 ${tone.text}`}
        aria-hidden="true"
      >
        <p
          className={`font-display font-extrabold leading-[0.85] ${slide.value.length > 4 ? "text-[64px]" : "text-[84px]"}`}
        >
          {slide.value}
        </p>
        <p className={`mt-1.5 text-[15px] font-semibold ${tone.sub}`}>
          {slide.label}
        </p>
      </div>
      {/* Al lado del número, sobre la línea del texto de abajo: así nunca se tapan. */}
      <p
        className={`absolute bottom-[50px] right-4 max-w-[38%] text-right text-xs font-semibold ${tone.sub}`}
        aria-hidden="true"
      >
        {slide.mark}
      </p>
    </div>
  );
}

/** Animación común de los trazos (se desactiva con "reducir movimiento" desde globals.css). */
export const DRAW =
  "transition-[stroke-dashoffset] duration-[1200ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none";
