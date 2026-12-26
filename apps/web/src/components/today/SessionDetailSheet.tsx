"use client";

import { useEffect, useRef } from "react";
import { SourceList } from "@/components/today/SourceList";
import { intensityInfo } from "@/lib/plan/intensity";
import type { SessionView } from "@/lib/plan/today-model";

type Props = {
  session: SessionView;
  /** Qué pasó con ella ("Planificada para hoy.", "Registrado: …"): el mismo texto de la tarjeta. */
  statusText: string;
  /** Pasa a la hoja de edición; sin ella (no hay plan guardado), no se ofrece. */
  onEdit?: () => void;
  onClose: () => void;
};

/**
 * Detalle de una sesión al tocar su tarjeta en Hoy (UX-1b): qué es, cómo se debería sentir y por qué el motor la
 * puso. Solo lectura: registrar sigue en la tarjeta y cambiarla, en la hoja de edición.
 */
export function SessionDetailSheet({ session: s, statusText, onEdit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    title.current?.focus();
  }, []);
  const intensity = intensityInfo(s.intensity);
  const section = "mt-4 rounded-[16px] border-[1.5px] border-line bg-white p-3.5";
  const heading = "text-sm font-semibold text-muted";

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      onClose={onClose}
      aria-labelledby="detail-title"
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="mx-auto max-h-[90dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="detail-title" ref={title} tabIndex={-1} className="font-display text-[30px] font-extrabold leading-tight outline-none">
          {s.title}
        </h2>
        {s.planBLine && <p className="mt-0.5 text-[15px] font-semibold">{s.planBLine}</p>}
        <p className="mt-1 text-[15px] text-muted">{statusText}</p>
        {s.slot && <p className="text-[15px] text-muted">{s.slot}</p>}

        {/* Con el plan B hecho, el título es lo que hiciste; la intensidad y las razones son de lo planificado. */}
        {s.doneSportId !== s.sportId && (
          <p className="mt-3 text-[15px] leading-[1.45]">
            Lo de abajo es de la sesión planificada: {s.sportName.toLocaleLowerCase("es-CL")}, {s.durationMin} min.
          </p>
        )}

        {s.guide && (
          <section aria-labelledby="detail-guide" className={section}>
            <h3 id="detail-guide" className={heading}>
              Qué hacer
            </h3>
            {s.guide.parts.map((p) => (
              <div key={p.title} className="mt-2.5">
                <h4 className="flex items-baseline justify-between gap-3">
                  <span className="text-[17px] font-bold">{p.title}</span>
                  <span className="shrink-0 text-sm text-muted">{p.time}</span>
                </h4>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-[15px] leading-[1.45]">
                  {p.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
            {s.guide.how && (
              <details open={s.guide.how.open} className="mt-3 border-t border-line pt-1">
                <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold underline underline-offset-4">
                  Cómo se hace cada ejercicio
                </summary>
                <dl className="flex flex-col gap-2 pb-1 text-[15px] leading-[1.45]">
                  {s.guide.how.items.map((x) => (
                    <div key={x.name}>
                      <dt className="font-semibold">{x.name}</dt>
                      <dd>{x.text}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            {s.guide.notes.map((line) => (
              <p key={line} className="mt-3 text-[15px] leading-[1.45]">
                {line}
              </p>
            ))}
            <SourceList links={s.guide.sources} />
          </section>
        )}

        <section aria-labelledby="detail-intensity" className={section}>
          <h3 id="detail-intensity" className={heading}>
            Intensidad planificada
          </h3>
          <p className="mt-1 text-xl font-bold">{intensity.label}</p>
          <p className="mt-0.5 text-[15px] leading-[1.45]">{intensity.help}</p>
        </section>

        <section aria-labelledby="detail-why" className={section}>
          <h3 id="detail-why" className={heading}>
            ¿Por qué esta sesión?
          </h3>
          <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-[1.45]">
            {s.why.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>

        <div className="mt-5 flex gap-2.5">
          {onEdit && (
            <button type="button" onClick={onEdit} className="h-[52px] flex-1 rounded-2xl border-[1.5px] border-line font-semibold">
              Cambiarla
            </button>
          )}
          <button type="button" onClick={onClose} className="h-[52px] flex-1 rounded-2xl bg-btn font-semibold text-btn-text">
            Listo
          </button>
        </div>
      </div>
    </dialog>
  );
}
