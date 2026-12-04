import type { CSSProperties } from "react";

type Props = {
  size?: number;
  className?: string;
  /** Color de los lentes de las antiparras. Por defecto, el del botón del tema activo. */
  lens?: string;
  /** Color de los "huecos" (nariz, puente): debe ser el color del fondo sobre el que va el logo. */
  hole?: string;
  /** Texto accesible. Si se omite, el logo es decorativo. */
  title?: string;
};

/**
 * Logo de proyectoToro: toro facetado con antiparras puestas ("estar toro" = estar fuerte).
 * El cuerpo usa `currentColor`; lentes y huecos se adaptan al fondo y al tema.
 * Diseño original (ver lienzo "proyectoToro — dirección visual").
 */
export function BullLogo({ size = 40, className, lens = "var(--btn)", hole = "var(--page)", title }: Props) {
  const style = { "--lens": lens, "--hole": hole } as CSSProperties;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={className}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {/* Cuernos y cara */}
      <path d="M5 13 L24 39 L40 44 L60 44 L76 39 L95 13 L86 46 L64 55 L36 55 L14 46 Z" fill="currentColor" />
      <path d="M33 50 L67 50 L63 73 L50 89 L37 73 Z" fill="currentColor" />
      {/* Correa de las antiparras */}
      <path d="M34.3 58 L20 54 M65.7 58 L80 54" stroke="currentColor" strokeWidth={4} strokeLinecap="round" fill="none" />
      {/* Lentes */}
      <path d="M37 55 L47 55 L48.5 59 L46 63 L38 63 L36 59 Z" fill="var(--lens)" />
      <path d="M53 55 L63 55 L64 59 L62 63 L54 63 L51.5 59 Z" fill="var(--lens)" />
      {/* Puente y nariz */}
      <path d="M47.5 58 h5 v2.5 h-5 Z M41 74 L46 74 L44 79 Z M54 74 L59 74 L56 79 Z" fill="var(--hole)" />
    </svg>
  );
}
