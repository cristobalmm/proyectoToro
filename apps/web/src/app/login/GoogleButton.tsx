"use client";

import { useFormStatus } from "react-dom";

/** Botón de envío con estado de carga: se deshabilita mientras redirige a Google. */
export function GoogleButton({ secondary = false }: { secondary?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`h-12 w-full rounded-[14px] text-base font-semibold transition-transform active:scale-[0.98] disabled:opacity-70 ${
        secondary ? "border-[1.5px] border-line text-ink" : "bg-card text-white"
      }`}
    >
      {pending ? "Abriendo Google…" : "Continuar con Google"}
    </button>
  );
}
