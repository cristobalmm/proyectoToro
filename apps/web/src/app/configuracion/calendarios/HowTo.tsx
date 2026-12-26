"use client";

import { useState, type ReactNode } from "react";
import type { CalendarProvider } from "@/lib/calendar/ics-url";

const GUIDES: Record<CalendarProvider, { button: string; open?: { href: string; text: string }; steps: ReactNode[]; note: string; leak: string }> = {
  iCloud: {
    button: "iPhone",
    steps: [
      <>Abre la app <b>Calendario</b> y toca <b>Calendarios</b>, abajo.</>,
      <>Busca el tuyo bajo <b>iCloud</b> y toca la <b>(i)</b> del lado.</>,
      <>Activa <b>Calendario público</b>, toca <b>Compartir enlace</b> y luego <b>Copiar</b>.</>,
      <>Vuelve aquí y pégalo.</>,
    ],
    note: "¿Tu calendario aparece bajo Gmail u Outlook, y no bajo iCloud? Entonces elige Google u Outlook aquí arriba.",
    leak: "Si el link se filtra, apaga y vuelve a activar Calendario público para tener uno nuevo.",
  },
  Google: {
    button: "Google",
    open: { href: "https://calendar.google.com/calendar/u/0/r/settings", text: "Abrir ajustes de Google Calendar" },
    steps: [
      <>Hazlo en un <b>computador</b>: la app del celular no muestra este link. Abre Toro ahí también.</>,
      <>En los ajustes de Google Calendar, a la izquierda, elige tu calendario bajo <b>Configuración de mis calendarios</b>.</>,
      <>Toca <b>Integrar calendario</b>.</>,
      <>Copia la <b>Dirección secreta en formato iCal</b> y pégala aquí.</>,
    ],
    note: "¿No aparece la dirección secreta? En cuentas de universidad o trabajo, la institución puede tenerla desactivada.",
    leak: "Si el link se filtra, en ese mismo lugar puedes restablecerlo para tener uno nuevo.",
  },
  Outlook: {
    button: "Outlook",
    open: { href: "https://outlook.office.com/calendar/", text: "Abrir Outlook" },
    steps: [
      <>En la web de Outlook, abre <b>Configuración → Calendario → Calendarios compartidos</b>.</>,
      <>En <b>Publicar un calendario</b>, elige el tuyo y cuánto detalle mostrar.</>,
      <>Toca <b>Publicar</b>, copia el link <b>ICS</b> y pégalo aquí.</>,
    ],
    note: "Si eliges mostrar solo cuándo estás ocupado, el plan evita esas horas, pero no sabrá si es un examen o un viaje.",
    leak: "Si el link se filtra, deja de publicar el calendario y publícalo de nuevo.",
  },
};

/** Los pasos de un solo proveedor a la vez: quien usa Google no tiene que leer los de iCloud (ADR 0046). */
export function HowTo() {
  const [provider, setProvider] = useState<CalendarProvider | null>(null);
  const guide = provider && GUIDES[provider];
  return (
    <div className="mt-4">
      <p id="provider-label" className="text-[15px] font-semibold">
        ¿Dónde tienes tu calendario?
      </p>
      <div role="group" aria-labelledby="provider-label" className="mt-2 grid grid-cols-3 gap-2">
        {(Object.keys(GUIDES) as CalendarProvider[]).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={provider === p}
            onClick={() => setProvider(p)}
            className={`h-12 rounded-xl text-[15px] font-semibold ring-[1.5px] ${provider === p ? "bg-ink text-white ring-ink" : "bg-white ring-line"}`}
          >
            {GUIDES[p].button}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {guide && (
          <div className="mt-3 rounded-[18px] bg-white p-4 text-[15px] leading-[1.45] ring-[1.5px] ring-line">
            <ol className="flex list-decimal flex-col gap-1.5 pl-5">
              {guide.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            {guide.open && (
              <a
                href={guide.open.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
              >
                {guide.open.text}
              </a>
            )}
            <p className="mt-2 text-[13px] text-muted">{guide.note}</p>
            <p className="mt-2 text-[13px] text-muted">{guide.leak}</p>
          </div>
        )}
      </div>
    </div>
  );
}
