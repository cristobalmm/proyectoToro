"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { InstallCard } from "@/components/pwa/InstallCard";
import { NotificationsCard } from "@/components/pwa/NotificationsCard";
import { nextTip, parseDismissed, tipsKey, type Tip } from "@/lib/discover";
import { notificationsView } from "@/lib/push/view";
import { installView, isIOS } from "@/lib/pwa/install";
import { savedInstallPrompt } from "@/lib/pwa/install-prompt";

const LINKS = {
  calendar: {
    title: "Conecta tu calendario",
    text: "Sirve el del iPhone, Google u Outlook: solo pegas un link. El plan evita tus horarios ocupados y baja la carga cuando tienes un examen. No guardamos el título de tus eventos.",
    href: "/configuracion/calendarios",
    action: "Conectar",
  },
  coach: {
    title: "Pregúntale al Coach",
    text: "Puedes escribirle “¿por qué tengo esta sesión?” o “mañana no puedo”. Te propone el cambio y tú decides.",
    href: "/coach",
    action: "Ir al Coach",
  },
} as const;

/**
 * Presenta en Inicio, de a una, las funciones que solo estaban en Ajustes (ADR 0045). "Ahora no" la descarta para
 * siempre en este teléfono. Sin nada que presentar, muestra `children` (el recordatorio de peso).
 */
export function DiscoverCard({ userId, hasCalendar, hasLogs, children }: { userId: string; hasCalendar: boolean | null; hasLogs: boolean; children?: ReactNode }) {
  // undefined hasta montar: depende del navegador.
  const [tip, setTip] = useState<Tip | null | undefined>(undefined);
  /** La que cerraste: si después toca otra, esa sí se muestra. */
  const [closedTip, setClosedTip] = useState<Tip | null>(null);
  const closed = closedTip !== null && closedTip === tip;
  const done = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ios = isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    const permission = "Notification" in window ? Notification.permission : "unknown";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lo que falta activar vive en el navegador
    setTip(
      nextTip({
        mobile: window.matchMedia("(pointer: coarse)").matches,
        install: installView({ standalone, ios, canPrompt: savedInstallPrompt() !== null }),
        // Con el permiso ya dado no se insiste (los detalles están en Ajustes).
        notifications: notificationsView({
          hasKey: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
          ios,
          standalone,
          supported: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
          permission,
          subscribed: permission === "granted",
          mine: permission === "granted",
        }),
        hasCalendar,
        hasLogs,
        dismissed: read(userId),
      }),
    );
  }, [userId, hasCalendar, hasLogs]);
  useEffect(() => {
    if (closed) done.current?.focus();
  }, [closed]);

  if (tip === undefined) return null;
  if (tip === null) return children;
  if (closed) {
    return (
      <p ref={done} tabIndex={-1} role="status" className="mx-6 mt-4 text-[14px] leading-[1.45] text-muted outline-none">
        Listo. Lo encuentras cuando quieras en {tip === "coach" ? "la barra de abajo" : "Ajustes"}.
      </p>
    );
  }
  const dismiss = () => write(userId, tip);
  const later = (
    <button
      type="button"
      onClick={() => {
        dismiss();
        setClosedTip(tip);
      }}
      className="h-11 px-3 text-sm font-semibold underline-offset-4 hover:underline"
    >
      Ahora no
    </button>
  );
  if (tip === "install" || tip === "notifications") {
    return (
      <div>
        {tip === "install" ? <InstallCard /> : <NotificationsCard />}
        <div className="mx-6 text-right">{later}</div>
      </div>
    );
  }
  const x = LINKS[tip];
  return (
    <section aria-labelledby="discover-title" className="mx-6 mt-4 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
      <h2 id="discover-title" className="text-base font-semibold">
        {x.title}
      </h2>
      <p className="mt-1 text-[14px] leading-[1.45] text-muted">{x.text}</p>
      <div className="mt-3 flex items-center gap-2">
        <Link href={x.href} onClick={dismiss} className="inline-flex h-11 items-center rounded-xl bg-btn px-4 text-sm font-semibold text-btn-text">
          {x.action}
        </Link>
        {later}
      </div>
    </section>
  );
}

// Sin almacenamiento, la sugerencia vuelve a aparecer: no es grave.
function read(userId: string): Tip[] {
  try {
    return parseDismissed(window.localStorage.getItem(tipsKey(userId)));
  } catch {
    return [];
  }
}
function write(userId: string, tip: Tip) {
  try {
    window.localStorage.setItem(tipsKey(userId), JSON.stringify([...new Set([...read(userId), tip])]));
  } catch {
    // Nada que hacer.
  }
}
