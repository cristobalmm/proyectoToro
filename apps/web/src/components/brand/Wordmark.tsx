import type { ElementType } from "react";
import { BullLogo } from "./BullLogo";

type Props = {
  size?: "sm" | "lg";
  /** Etiqueta HTML: `h1` en el login, `p` (decorativo) en la pared de la piscina. */
  as?: ElementType;
  className?: string;
  decorative?: boolean;
};

const SIZES = {
  sm: { text: "text-[26px]", logo: 34, gap: "gap-1.5" },
  lg: { text: "text-[52px]", logo: 66, gap: "gap-2.5" },
};

/**
 * Marca completa: "proyectoToro" con el toro a la derecha.
 * Está pensada para ir "pintada" sobre la pared de azulejos de la piscina.
 */
export function Wordmark({ size = "sm", as: Tag = "p", className = "", decorative = false }: Props) {
  const s = SIZES[size];
  return (
    <Tag
      className={`flex items-center ${s.gap} font-display font-extrabold leading-none text-[#0b3a53] ${s.text} ${className}`}
      aria-hidden={decorative || undefined}
    >
      <span>proyectoToro</span>
      <BullLogo size={s.logo} lens="#2a9dbf" hole="#e9f2f4" />
    </Tag>
  );
}
