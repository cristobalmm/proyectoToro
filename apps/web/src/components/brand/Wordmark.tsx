import type { ElementType } from "react";
import { BullLogo } from "./BullLogo";

type Props = {
  size?: "sm" | "lg";
  /** `paint`: pintada en la pared de la piscina. `chalk`: escrita con tiza sobre la arcilla. */
  variant?: "paint" | "chalk";
  /** Etiqueta HTML: `h1` en el login, `p` (decorativo) en la pared de la piscina. */
  as?: ElementType;
  className?: string;
  decorative?: boolean;
  /** Colores propios del fondo donde va (temas de los deportes nuevos): texto (clase), lentes y hueco del toro. */
  tone?: { color: string; lens: string; hole: string };
};

const SIZES = {
  sm: { text: "text-[26px]", logo: 34, gap: "gap-1.5" },
  lg: { text: "text-[52px]", logo: 66, gap: "gap-2.5" },
};

const VARIANTS = {
  paint: { color: "text-[#0b3a53]", lens: "#2a9dbf", hole: "#e9f2f4", extra: "" },
  // Tiza: blanco con grano (máscara de ruido) y lentes color pelota de tenis. El hueco es la arcilla.
  chalk: { color: "text-white chalk", lens: "#e9f06b", hole: "#c0582f", extra: "opacity-95" },
};

/**
 * Marca completa: "proyectoToro" con el toro a la derecha.
 * Va "pintada" en la pared de la piscina o "escrita con tiza" en la cancha de arcilla.
 */
export function Wordmark({ size = "sm", variant = "paint", as: Tag = "p", className = "", decorative = false, tone }: Props) {
  const s = SIZES[size];
  const v = tone ? { ...VARIANTS[variant], ...tone } : VARIANTS[variant];
  return (
    <Tag
      className={`flex items-center ${s.gap} font-display font-extrabold leading-none ${v.color} ${v.extra} ${s.text} ${className}`}
      aria-hidden={decorative || undefined}
    >
      <span>proyectoToro</span>
      <BullLogo size={s.logo} lens={v.lens} hole={v.hole} />
    </Tag>
  );
}
