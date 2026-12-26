"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NEWS, newsKey, unseenNews, type NewsItem } from "@/lib/news";

/**
 * Tarjeta de novedades (ADR 0048): se abre sola en Inicio la primera vez que entras después de una actualización.
 * Queda vista al cerrarla o al ir a una de ellas; si sales de la app sin tocarla, vuelve a aparecer.
 * Sin `userId` (vista previa) no guarda nada.
 */
export function NewsSheet({ userId, startedOn }: { userId: string | null; startedOn: string | null }) {
  // Vacía hasta montar: lo que ya viste vive en el navegador.
  const [items, setItems] = useState<NewsItem[]>([]);
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const open = items.length > 0;

  useEffect(() => {
    const unseen = unseenNews(NEWS, userId && read(userId), startedOn);
    // Cuenta nueva: queda al día, para que la próxima actualización sí se anuncie aunque salga hoy mismo.
    if (unseen.length === 0) markSeen(userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lo que ya viste vive en el navegador
    setItems(unseen);
  }, [userId, startedOn]);
  useEffect(() => {
    if (!open) return;
    if (!ref.current?.open) ref.current?.showModal();
    title.current?.focus();
  }, [open]);

  if (!open) return null;
  const close = () => {
    markSeen(userId);
    setItems([]);
  };

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === ref.current && close()}
      onClose={close}
      aria-labelledby="news-title"
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="mx-auto max-h-[90dvh] max-w-[430px] overflow-y-auto rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="news-title" ref={title} tabIndex={-1} className="font-display text-[30px] font-extrabold leading-tight outline-none">
          Novedades en Toro
        </h2>
        <p className="mt-1 text-[15px] text-muted">{items.length === 1 ? "Tócala para ir a verla." : "Toca una para ir a verla."}</p>
        <ul className="mt-4 flex flex-col gap-2.5">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={n.href}
                onClick={close}
                className="flex items-center justify-between gap-3 rounded-[18px] border-[1.5px] border-line bg-white p-4 active:scale-[0.98]"
              >
                <span className="min-w-0">
                  <span className="block text-base font-semibold leading-tight">{n.title}</span>
                  <span className="mt-1 block text-[14px] leading-[1.45] text-muted">{n.text}</span>
                  <span className="mt-1.5 block text-[14px] font-semibold leading-[1.45]">{n.where}</span>
                </span>
                <span aria-hidden="true" className="text-xl">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <button type="button" onClick={close} className="mt-5 h-[52px] w-full rounded-2xl bg-btn font-semibold text-btn-text">
          Entendido
        </button>
      </div>
    </dialog>
  );
}

// Sin almacenamiento, la tarjeta vuelve a aparecer: no es grave.
function read(userId: string): string | null {
  try {
    return window.localStorage.getItem(newsKey(userId));
  } catch {
    return null;
  }
}
function markSeen(userId: string | null) {
  const newest = NEWS[0];
  if (!userId || !newest) return;
  try {
    window.localStorage.setItem(newsKey(userId), newest.id);
  } catch {
    // Nada que hacer.
  }
}
