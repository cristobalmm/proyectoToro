"use client";

import { useFormStatus } from "react-dom";

/** Botón de envío con estado de carga: se deshabilita mientras redirige a Google. */
export function GoogleButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="h-12 w-full rounded-[14px] bg-card text-base font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-70"
    >
      {pending ? "Abriendo Google…" : "Continuar con Google"}
    </button>
  );
}
