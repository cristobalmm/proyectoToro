import Link from "next/link";
import { redirect } from "next/navigation";
import { BottomNav } from "@/components/nav/BottomNav";
import { calendarStatus } from "@/lib/calendar/status";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { CalendarKind } from "@coach/core";
import { AddCalendarForm } from "./AddCalendarForm";
import { CalendarRow, type CalendarRowData } from "./CalendarRow";

export const metadata = { title: "Calendarios — proyectoToro" };

const PREVIEW: CalendarRowData[] = [
  { id: 1, label: "Examen", kind: "exam", status: { tone: "ok", text: "Leído hace 12 min." } },
  { id: 2, label: "Pega", kind: "busy", status: { tone: "ok", text: "Leído hace 12 min." } },
  { id: 3, label: "Casa", kind: "mixed", status: { tone: "error", text: "El link ya no funciona. Puede que se haya desactivado el calendario público: genera uno nuevo y vuelve a pegarlo." } },
];

/**
 * Ajustes → Calendarios (ADR 0012, 0013): conectar los calendarios publicados de iCloud y Outlook
 * y decir qué significa cada uno. El link nunca vuelve al navegador: solo nombre, tipo y estado.
 */
export default async function CalendarsPage() {
  const preview = !isSupabaseConfigured();
  let rows = PREVIEW;
  let loadError = false;

  if (!preview) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    // Columnas permitidas al usuario (0005, 0010, 0011): encrypted_secret no está entre ellas.
    const { data, error } = await supabase
      .from("calendar_connections")
      .select("id, label, kind, last_synced_at, last_error, fail_count")
      .order("label");
    loadError = Boolean(error);
    if (error) console.error("[calendarios] error al cargar", error.code);
    // eslint-disable-next-line react-hooks/purity -- componente de servidor: se dibuja una vez por visita
    const now = Date.now();
    rows = (data ?? []).map((c) => ({
      id: c.id as number,
      label: c.label as string,
      kind: c.kind as CalendarKind,
      status: calendarStatus({ last_synced_at: c.last_synced_at, last_error: c.last_error, fail_count: c.fail_count ?? 0 }, now),
    }));
  }

  return (
    <div data-sport="swimming" className="min-h-dvh bg-page text-ink">
      <main className="mx-auto max-w-[430px] px-6 pb-28 pt-12">
        <Link href="/configuracion" className="inline-flex h-11 items-center text-sm font-semibold underline-offset-4 hover:underline">
          Volver a Ajustes
        </Link>
        <h1 className="mt-2 font-display text-[40px] font-extrabold leading-none">Calendarios</h1>
        <p className="mt-2 text-[15px] leading-[1.45] text-muted">
          Con tus calendarios, el plan evita tus horarios ocupados, baja la intensidad cerca de evaluaciones y sabe cuándo
          estás fuera de casa. Solo se guarda cuándo empieza y termina cada evento, nunca su título.
        </p>

        {loadError ? (
          <p className="mt-6 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line" role="alert">
            No se pudieron cargar tus calendarios. Recarga la página.
          </p>
        ) : (
          <section className="mt-8" aria-labelledby="connected-title">
            <h2 id="connected-title" className="font-display text-[26px] font-extrabold leading-none">
              Conectados
            </h2>
            {rows.length === 0 ? (
              <p className="mt-3 text-[15px] text-muted">Todavía no conectas ninguno.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-2.5">
                {rows.map((r) => (
                  <CalendarRow key={r.id} row={r} disabled={preview} />
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="mt-10" aria-labelledby="add-title">
          <h2 id="add-title" className="font-display text-[26px] font-extrabold leading-none">
            Agregar un calendario
          </h2>
          <HowTo />
          <AddCalendarForm disabled={preview} />
        </section>
      </main>
      <BottomNav />
    </div>
  );
}

function HowTo() {
  return (
    <div className="mt-3 flex flex-col gap-2 text-[15px] leading-[1.45]">
      <details className="rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
        <summary className="cursor-pointer font-semibold">Cómo sacar el link en el iPhone (iCloud)</summary>
        <ol className="mt-2 list-decimal pl-5 text-muted">
          <li>Abre la app Calendario y toca Calendarios, abajo.</li>
          <li>Toca la (i) junto al calendario.</li>
          <li>Activa Calendario público y toca Compartir enlace → Copiar.</li>
          <li>Vuelve aquí y pégalo. Repite con cada calendario.</li>
        </ol>
      </details>
      <details className="rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
        <summary className="cursor-pointer font-semibold">Cómo sacar el link de Outlook</summary>
        <ol className="mt-2 list-decimal pl-5 text-muted">
          <li>En outlook.office.com, abre Configuración → Calendario → Calendarios compartidos.</li>
          <li>En Publicar un calendario, elige tu calendario y el permiso Puede ver cuándo estoy ocupado.</li>
          <li>Toca Publicar y copia el link ICS.</li>
        </ol>
        <p className="mt-2 text-muted">Con ese permiso Outlook no comparte los títulos: elige el tipo Ocupado.</p>
      </details>
      <p className="text-sm text-muted">
        El link funciona como una llave: no lo compartas. Si se filtra, desactiva y vuelve a activar el calendario público
        para generar uno nuevo.
      </p>
    </div>
  );
}
