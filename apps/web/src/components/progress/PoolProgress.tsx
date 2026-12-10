import { Wordmark } from "@/components/brand/Wordmark";

import type { MetricSlide } from "@/lib/plan/metric-slide-type";

type Props = {
  slide: Pick<
    MetricSlide,
    "ratio" | "value" | "label" | "mark" | "description"
  >;
};

const FLOATS = Array.from({ length: 20 }, (_, i) =>
  i % 5 === 0 ? "bg-buoy" : "bg-white",
);

/**
 * Natación: cada métrica es una piscina que se llena. La corchera (boyas rojas y blancas) marca el 100%.
 */
export function PoolProgress({ slide }: Props) {
  const pct = Math.min(Math.max(slide.ratio, 0), 1);
  // El agua sube como máximo hasta la corchera (≈ 68% del alto; arriba quedan la marca y su texto).
  const waterHeight = `${Math.round(pct * 68)}%`;

  return (
    <div
      className="surface-tiles relative h-[290px] overflow-hidden rounded-[28px] border-[6px] border-white shadow-[0_0_0_1.5px_#cfe0e4]"
      role="img"
      aria-label={slide.description}
    >
      {/* La marca pintada en la pared de la piscina, sobre la corchera */}
      <Wordmark decorative className="absolute left-3.5 top-2.5" />
      {/* Hasta 2 líneas de texto (46–78 px) caben sobre la corchera, que va a 82 px: el texto nunca queda tapado. */}
      <p
        className="absolute right-3.5 top-[46px] line-clamp-2 max-w-[62%] text-right text-xs font-semibold leading-4 text-[#0b3a53]"
        aria-hidden="true"
      >
        {slide.mark}
      </p>
      <div
        className="absolute inset-x-0 top-[82px] flex h-3 items-center gap-[3px] px-1.5"
        aria-hidden="true"
      >
        {FLOATS.map((color, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded-full ${color}`} />
        ))}
      </div>

      <div
        className="absolute inset-x-0 bottom-0 transition-[height] duration-[1100ms] motion-reduce:transition-none ease-[cubic-bezier(.2,.8,.2,1)]"
        style={{ height: waterHeight }}
        aria-hidden="true"
      >
        <svg
          className="animate-wave-slow absolute -top-3.5 left-0 h-4 w-[200%]"
          viewBox="0 0 800 16"
          preserveAspectRatio="none"
        >
          <path
            d="M0 8 Q50 0 100 8 T200 8 T300 8 T400 8 T500 8 T600 8 T700 8 T800 8 V16 H0Z"
            fill="#b9e4ef"
          />
        </svg>
        <svg
          className="animate-wave absolute -top-2.5 left-0 h-3 w-[200%]"
          viewBox="0 0 800 12"
          preserveAspectRatio="none"
        >
          <path
            d="M0 6 Q40 0 80 6 T160 6 T240 6 T320 6 T400 6 T480 6 T560 6 T640 6 T720 6 T800 6 V12 H0Z"
            fill="#8ed3e6"
          />
        </svg>
        <div className="absolute inset-0 bg-[#8ed3e6]" />
        <div className="absolute inset-x-0 bottom-0 h-[38%] bg-[#6cc3dc]" />
      </div>

      <div
        className="absolute bottom-[18px] left-5 text-[#0b3a53]"
        aria-hidden="true"
      >
        <p
          className={`font-display font-extrabold leading-[0.85] ${slide.value.length > 4 ? "text-[80px]" : "text-[104px]"}`}
        >
          {slide.value}
        </p>
        <p className="mt-1.5 text-[15px] font-semibold">{slide.label}</p>
      </div>
    </div>
  );
}
