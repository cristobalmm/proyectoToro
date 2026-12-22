"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { editPlan } from "@/app/actions/plan-edit";
import { STALE } from "@/lib/plan/plan-messages";
import type { SessionView } from "@/lib/plan/today-model";
import { saveFailure } from "@/lib/save-failure";

type Props = {
  session: SessionView;
  /** El plan que estás viendo: mover la sesión se guarda solo sobre ese. */
  planId: string | null;
  /** Dejarla como no hecha (el registro optimista vive en la pantalla). */
  onSkip: () => void;
  /** Con mensaje: se movió, o el plan ya había cambiado. Sin mensaje: cancelaste. */
  onClose: (message?: string) => void;
};

/**
 * "No pude" (UX-2): en vez de solo marcarla, ofrece otro día. Mover usa la misma edición que "Ponla otro día" en
 * Editar (ADR 0018 §4). Si el motor no encuentra otro día, no cambia nada y aquí mismo queda la otra opción.
 */
export function CouldNotSheet({ session, planId, onSkip, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    title.current?.focus();
  }, []);

  // Mientras se guarda no se puede cerrar: así siempre se ve el resultado.
  const close = () => {
    if (!pending) onClose();
  };
  // El botón se desactiva mientras guarda y pierde el foco: con un error vuelve al título, dentro de la hoja.
  const fail = (message: string) => {
    setError(message);
    title.current?.focus();
  };
  const relocate = () => {
    setError(null);
    startTransition(async () => {
      try {
        const r = await editPlan({ kind: "remove", sessionId: session.id, mode: "relocate" }, planId, []);
        if (r.status === "saved") onClose(["Listo.", ...r.notices].join(" "));
        else if (r.status === "error" && r.message === STALE) {
          router.refresh();
          onClose(r.message);
        } else fail(r.status === "error" ? r.message : r.warnings.map((w) => w.message).join(" "));
      } catch (e) {
        fail(saveFailure(e).message);
      }
    });
  };

  const option = "rounded-[16px] border-[1.5px] border-line bg-white p-3.5 text-left disabled:opacity-60";
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // Si el navegador cierra el diálogo por su cuenta mientras se guarda, se reabre para mostrar el resultado.
      onClose={() => (pending ? ref.current?.showModal() : onClose())}
      onClick={(e) => e.target === ref.current && close()}
      aria-labelledby="couldnot-title"
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div
        aria-busy={pending}
        className="mx-auto max-h-[90dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="couldnot-title" ref={title} tabIndex={-1} className="font-display text-[30px] font-extrabold leading-tight outline-none">
          ¿Qué hacemos con esta sesión?
        </h2>
        <p className="mt-1 text-[15px] text-muted">{session.title}</p>
        <div className="mt-4 flex flex-col gap-2.5">
          <button type="button" onClick={relocate} disabled={pending} className={option}>
            <span className="block font-semibold">Ponla otro día</span>
            <span className="mt-0.5 block text-[13px] text-muted">
              Tu meta no cambia. El motor busca lugar en tus horarios y puede mover o cambiar lo que queda de tu semana.
            </span>
          </button>
          <button type="button" onClick={onSkip} disabled={pending} className={option}>
            <span className="block font-semibold">Dejarla como no hecha</span>
            <span className="mt-0.5 block text-[13px] text-muted">Tu semana queda igual por hoy. Mañana el motor revisa lo que queda.</span>
          </button>
        </div>
        <p className="mt-3 min-h-5 text-sm" aria-live="polite">
          {pending ? "Buscando otro día…" : error ? <span className="text-buoy">{error}</span> : ""}
        </p>
        <button
          type="button"
          onClick={close}
          aria-disabled={pending}
          className="mt-2 h-[52px] w-full rounded-2xl border-[1.5px] border-line font-semibold aria-disabled:opacity-60"
        >
          Cancelar
        </button>
      </div>
    </dialog>
  );
}
