import type { CSSProperties } from "react";

/**
 * El toro de BullLogo partido en facetas que se encienden una a una (cuernos, frente, hocico, antiparras), se quedan
 * llenas un momento y vuelven a empezar. Es una animación en ciclo, no un porcentaje: Next no sabe cuánto falta.
 * Mismo dibujo que BullLogo (las facetas juntas forman su silueta). Con menos movimiento, el toro aparece lleno.
 */
export function LoadingBull({ size = 112 }: { size?: number }) {
  const style = { "--lens": "var(--btn)", "--hole": "var(--page)" } as CSSProperties;
  // Un trazo fino del mismo color tapa las costuras entre facetas.
  const facet = { fill: "currentColor", stroke: "currentColor", strokeWidth: 0.6, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={style} aria-hidden="true" className="text-ink">
      {/* Silueta tenue de una sola pieza (sin costuras ni zonas más oscuras donde se superponen las facetas). */}
      <g opacity={0.16}>
        <path d="M5 13 L24 39 L40 44 L60 44 L76 39 L95 13 L86 46 L64 55 L36 55 L14 46 Z" fill="currentColor" />
        <path d="M33 50 L67 50 L63 73 L50 89 L37 73 Z" fill="currentColor" />
        <path d="M34.3 58 L20 54 M65.7 58 L80 54" stroke="currentColor" strokeWidth={4} strokeLinecap="round" fill="none" />
      </g>
      {/* Cuernos y frente (la primera forma de BullLogo, en tres facetas) */}
      <path className="facet facet-0" d="M5 13 L24 39 L40 44 L36 55 L14 46 Z" {...facet} />
      <path className="facet facet-1" d="M95 13 L76 39 L60 44 L64 55 L86 46 Z" {...facet} />
      <path className="facet facet-2" d="M40 44 L60 44 L64 55 L36 55 Z" {...facet} />
      {/* Hocico (la segunda forma, en dos facetas) */}
      <path className="facet facet-3" d="M33 50 L67 50 L64.9 62 L35.1 62 Z" {...facet} />
      <path className="facet facet-4" d="M35.1 62 L64.9 62 L63 73 L50 89 L37 73 Z" {...facet} />
      {/* Antiparras: correa y lentes */}
      <path className="facet facet-5" d="M34.3 58 L20 54 M65.7 58 L80 54" stroke="currentColor" strokeWidth={4} strokeLinecap="round" fill="none" />
      <path className="facet facet-6" d="M37 55 L47 55 L48.5 59 L46 63 L38 63 L36 59 Z M53 55 L63 55 L64 59 L62 63 L54 63 L51.5 59 Z" fill="var(--lens)" />
      {/* Puente y nariz: siempre del color del fondo */}
      <path d="M47.5 58 h5 v2.5 h-5 Z M41 74 L46 74 L44 79 Z M54 74 L59 74 L56 79 Z" fill="var(--hole)" />
    </svg>
  );
}
