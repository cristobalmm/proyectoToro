import { fromAvailabilitySlots, withoutRoutineSlots, type Experience, type SetupInput } from "@coach/core";
import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { routineOf } from "@/lib/plan/routine";
import { BottomNav } from "@/components/nav/BottomNav";
import { InstallCard } from "@/components/pwa/InstallCard";
import { NotificationsCard } from "@/components/pwa/NotificationsCard";
import { SignOutButton } from "@/components/pwa/SignOutButton";
import { SetupForm, type CatalogSport } from "./SetupForm";

export const metadata = { title: "Arma tu semana — proyectoToro" };

/** Catálogo de respaldo para la vista previa sin Supabase (mismo contenido que las migraciones). */
const PREVIEW_CATALOG: CatalogSport[] = [
  { id: "swimming", name: "Natación", requirements: ["pool"], defaultDuration: 45 },
  { id: "tennis", name: "Tenis", requirements: ["court", "partner"], defaultDuration: 60 },
  { id: "running", name: "Trote", requirements: [], defaultDuration: 30 },
  { id: "bodyweight", name: "Peso corporal", requirements: [], defaultDuration: 25 },
  { id: "football", name: "Fútbol", requirements: ["field", "partner"], defaultDuration: 90 },
  { id: "hiking", name: "Trekking", requirements: [], defaultDuration: 120 },
  { id: "gym", name: "Gimnasio", requirements: ["gym"], defaultDuration: 60 },
];

const EMPTY: SetupInput = { targetDaysPerWeek: 3, focusSportId: null, sports: [], availability: [] };

export default async function SetupPage() {
  let catalog = PREVIEW_CATALOG;
  let initial = EMPTY;
  let firstTime = true;
  let loadError = false;
  let canSave = isSupabaseConfigured();
  let userId: string | null = null;
  /** Sin la migración 0026 la pregunta no aparece (ADR 0045). */
  let asksExperience = !canSave;

  /** Sin la migración 0027 no se ofrece el plan fijo (ADR 0047). */
  let asksRoutine = !canSave;

  if (canSave) {
    const supabase = await createClient();
    // RLS: todas estas consultas solo pueden devolver filas del usuario actual (o el catálogo público).
    const [sportsRes, profileRes, userSportsRes, availabilityRes, experienceRes, routineRes] = await Promise.all([
      supabase.from("sports").select("id, name, requirements, default_duration_min").order("name"),
      supabase.from("profiles").select("id, target_days_per_week, focus_sport_id, setup_completed_at").single(),
      supabase.from("user_sports").select("sport_id, typical_duration_min"),
      supabase.from("availability").select("weekday, start_time"),
      supabase.from("profiles").select("experience").single(),
      supabase.from("routine_sessions").select("weekday, sport_id, part"),
    ]);

    // Si algo falla al cargar, NO se ofrece guardar: un formulario vacío pisaría la configuración real.
    // Solo la columna inexistente (falta la migración 0026) esconde la pregunta; otro error es un error.
    const noExperience = experienceRes.error?.code === "42703";
    asksExperience = !experienceRes.error;
    const experienceError = noExperience ? null : experienceRes.error;
    const routine = routineOf(routineRes);
    asksRoutine = routine !== null && routine !== "error";
    loadError = Boolean(routine === "error" || sportsRes.error || profileRes.error || userSportsRes.error || availabilityRes.error || experienceError);
    if (loadError) {
      console.error("[setup] error al cargar", sportsRes.error ?? profileRes.error ?? userSportsRes.error ?? availabilityRes.error ?? experienceError ?? routineRes.error);
      canSave = false;
    }

    if (sportsRes.data?.length) {
      catalog = sportsRes.data.map((s) => ({
        id: s.id,
        name: s.name,
        requirements: s.requirements ?? [],
        defaultDuration: s.default_duration_min,
      }));
    }
    userId = (profileRes.data?.id as string | undefined) ?? null;
    firstTime = !profileRes.data?.setup_completed_at;
    initial = {
      // Quien ya usaba la app antes de esta pregunta sigue igual: "ya entreno".
      experience: (experienceRes.data?.experience as Experience | null | undefined) ?? (firstTime ? null : "regular"),
      targetDaysPerWeek: profileRes.data?.target_days_per_week ?? 3,
      // Un foco que ya no está entre tus deportes se muestra como "Ninguno en particular".
      focusSportId: (userSportsRes.data ?? []).some((u) => u.sport_id === profileRes.data?.focus_sport_id)
        ? (profileRes.data?.focus_sport_id ?? null)
        : null,
      routine: Array.isArray(routine) && routine.length > 0 ? routine : null,
      sports: (userSportsRes.data ?? []).map((u) => ({
        sportId: u.sport_id,
        typicalDurationMin: u.typical_duration_min ?? 45,
      })),
      // Sin las franjas del plan fijo: el formulario las suma solo, y si cambias un día la anterior no queda marcada.
      availability: withoutRoutineSlots(fromAvailabilitySlots(
        (availabilityRes.data ?? []).map((a) => ({ weekday: a.weekday, startTime: a.start_time })),
      ), Array.isArray(routine) ? routine : []),
    };
  }

  return (
    <div data-sport="swimming" className="min-h-dvh bg-page text-ink">
      <main className="mx-auto max-w-[430px]">
        <header className="px-6 pt-12">
          {!firstTime && (
            <div className="mb-4 flex items-center justify-between">
              <Link href="/" className="inline-flex h-11 items-center text-sm font-semibold underline-offset-4 hover:underline">
                Volver
              </Link>
              <SignOutButton />
            </div>
          )}
          <h1 className="font-display text-[40px] font-extrabold leading-none">Arma tu semana</h1>
          <p className="mt-2 text-[15px] leading-[1.45] text-muted">
            {firstTime
              ? "Con esto la app arma tu plan. Lo puedes cambiar cuando quieras desde Ajustes."
              : "Cambia lo que necesites: tu plan se ajusta con lo que guardes."}
          </p>
        </header>
        {!firstTime && <InstallCard />}
        {!firstTime && <NotificationsCard />}
        {!firstTime && (
          <Link
            href="/configuracion/calendarios"
            className="mx-6 mt-2.5 flex min-h-[56px] items-center justify-between rounded-[18px] bg-white px-4 py-3 ring-[1.5px] ring-line"
          >
            <span>
              <span className="block font-semibold">Calendarios</span>
              <span className="block text-[13px] text-muted">Exámenes, horarios ocupados y vacaciones</span>
            </span>
            <span aria-hidden="true" className="text-xl">›</span>
          </Link>
        )}
        {!firstTime && (
          <Link
            href="/configuracion/cuerpo"
            className="mx-6 mt-2.5 flex min-h-[56px] items-center justify-between rounded-[18px] bg-white px-4 py-3 ring-[1.5px] ring-line"
          >
            <span>
              <span className="block font-semibold">Tu cuerpo</span>
              <span className="block text-[13px] text-muted">Estatura, peso y recordatorio</span>
            </span>
            <span aria-hidden="true" className="text-xl">›</span>
          </Link>
        )}
        {/* También la primera vez: quien no quiere seguir puede leer qué se guarda y borrar su cuenta. */}
        <Link
          href="/privacidad"
          className="mx-6 mt-2.5 flex min-h-[56px] items-center justify-between rounded-[18px] bg-white px-4 py-3 ring-[1.5px] ring-line"
        >
          <span>
            <span className="block font-semibold">Privacidad</span>
            <span className="block text-[13px] text-muted">Qué guardamos, quién lo recibe y cómo borrar tu cuenta</span>
          </span>
          <span aria-hidden="true" className="text-xl">›</span>
        </Link>
        {loadError ? (
          <div className="mx-6 mt-8 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line" role="alert">
            <p className="text-[15px] leading-[1.45]">
              No se pudo cargar tu configuración. Para no perder lo que ya tienes guardado, recarga la página antes de
              hacer cambios.
            </p>
          </div>
        ) : (
          <SetupForm key={userId ?? "preview"} catalog={catalog} initial={initial} canSave={canSave} asksExperience={asksExperience} asksRoutine={asksRoutine} userId={userId} withNav={!firstTime} />
        )}

      </main>
      {!firstTime && <BottomNav />}
    </div>
  );
}
