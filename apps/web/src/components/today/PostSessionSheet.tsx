"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { CardView } from "@/lib/plan/post-session-text";

type Props = {
  card: CardView;
  /** El texto honesto de la semana (el mismo de Hoy). */
  weekText: string;
  /** Tu próxima sesión planificada, si hay. */
  next: { when: string; title: string } | null;
  /** Recién registrada (el título lo dice). */
  justSaved: boolean;
  onClose: () => void;
};

/**
 * Tarjeta después de una sesión (fase 3a-6, sin IA): qué hiciste, energía estimada, qué trabajaste, tu progreso
 * y tu semana. Cada parte aparece solo si hay datos para decirla con honestidad (core: postSessionCard).
 */
export function PostSessionSheet({ card, weekText, next, justSaved, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    // El foco va al título (no a "Listo", al final): así se lee desde arriba y no se pierde el comienzo en móviles chicos.
    title.current?.focus();
  }, []);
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
      aria-labelledby="card-title"
      aria-describedby={justSaved ? "card-saved" : undefined}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="mx-auto max-h-[90dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        {justSaved && (
          <p id="card-saved" className="text-sm font-semibold text-done">
            Registrado
          </p>
        )}
        <h2 id="card-title" ref={title} tabIndex={-1} className="font-display text-[30px] font-extrabold leading-tight outline-none">
          {card.title}
        </h2>
        {card.pace && <p className="mt-1 text-[15px]">{card.pace}</p>}

        {card.achievements && (
          <section aria-labelledby="card-achievements" className="mt-4 rounded-[18px] border-2 border-[#c98f12] bg-achievement px-4 py-3 text-ink">
            <h3 id="card-achievements" className="flex items-center gap-2 font-display text-xl font-bold">
              <span aria-hidden="true">★</span>
              {card.achievements.title}
            </h3>
            <ul className="mt-1 flex flex-col gap-1 text-[15px] leading-[1.45]">
              {card.achievements.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </section>
        )}

        {card.energy && (
          <section aria-labelledby="card-energy" className={section}>
            <h3 id="card-energy" className={heading}>
              Energía
            </h3>
            <p className="mt-1 text-xl font-bold">{card.energy.text}</p>
            <p className="mt-0.5 text-[13px] text-muted">{card.energy.note}</p>
            {card.energy.addWeight && (
              <Link
                href="/configuracion/cuerpo"
                className="mt-2 inline-flex h-11 items-center rounded-xl border-[1.5px] border-ink px-4 text-sm font-semibold"
              >
                Registrar mi peso
              </Link>
            )}
          </section>
        )}

        {card.gym?.volume && (
          <section aria-labelledby="card-gym-volume" className={section}>
            <h3 id="card-gym-volume" className={heading}>
              Volumen de esta sesión
            </h3>
            <p className="mt-1 text-xl font-bold">{card.gym.volume.text}</p>
            {card.gym.volume.compare && <p className="mt-0.5 text-[15px] leading-[1.45]">{card.gym.volume.compare}</p>}
            <p className="mt-1 text-[13px] text-muted">{card.gym.volume.note}</p>
          </section>
        )}

        {card.gym && card.gym.bests.length > 0 && (
          <section aria-labelledby="card-gym-bests" className={section}>
            <h3 id="card-gym-bests" className={heading}>
              Tus pesos
            </h3>
            <ul className="mt-1 flex flex-col gap-1 text-[15px] leading-[1.45]">
              {card.gym.bests.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </section>
        )}

        {card.route && (
          <section aria-labelledby="card-route" className={section}>
            <h3 id="card-route" className={heading}>
              {card.route.title}
            </h3>
            <p className="mt-1 text-[15px] leading-[1.45]">{card.route.text}</p>
            {card.route.note && <p className="mt-0.5 text-[13px] text-muted">{card.route.note}</p>}
          </section>
        )}

        {card.progress.length > 0 && (
          <section aria-labelledby="card-progress" className={section}>
            <h3 id="card-progress" className={heading}>
              Tu progreso
            </h3>
            <ul className="mt-1 flex flex-col gap-1 text-[15px] leading-[1.45]">
              {card.progress.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        )}

        {card.worked && (
          <section aria-labelledby="card-worked" className={section}>
            <h3 id="card-worked" className={heading}>
              {card.worked.title}
            </h3>
            <dl className="mt-1 flex flex-col gap-1.5 text-[15px] leading-[1.45]">
              {card.worked.groups.map((g) => (
                <div key={g.label}>
                  <dt className="font-semibold">{g.label}</dt>
                  <dd>{g.muscles.join(", ")}</dd>
                </div>
              ))}
            </dl>
            {card.worked.caveat && <p className="mt-2 text-[13px] text-muted">{card.worked.caveat}</p>}
            <p className="mt-1 text-[12px] text-muted">{card.worked.sources}</p>
          </section>
        )}

        <section aria-labelledby="card-week" className={section}>
          <h3 id="card-week" className={heading}>
            Tu semana
          </h3>
          <p className="mt-1 text-[15px] leading-[1.45]">{weekText}</p>
          {next && <p className="mt-1 text-[15px] leading-[1.45]">{`Lo que sigue: ${next.when}, ${next.title.toLowerCase()}.`}</p>}
        </section>

        <form method="dialog" className="mt-5">
          <button className="h-[52px] w-full rounded-2xl bg-btn font-semibold text-btn-text">Listo</button>
        </form>
      </div>
    </dialog>
  );
}
