import { addDays, MAX_WEIGHT_BACKDATE_DAYS } from "@coach/core";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BottomNav } from "@/components/nav/BottomNav";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm, WeightForm, WeightHistory, type BodyProfile, type WeightRowData } from "./BodyForms";

export const metadata = { title: "Tu cuerpo y tu meta — proyectoToro" };

/** Cuántos pesos se muestran en el historial (uno cada 4 semanas ≈ 2 años). */
const HISTORY_ROWS = 24;

const PREVIEW_PROFILE: BodyProfile = { targetDays: 3, heightCm: 178, reminder: true };
const PREVIEW_WEIGHTS: WeightRowData[] = [
  { id: 2, measuredOn: "2026-11-09", weightKg: 78.4 },
  { id: 1, measuredOn: "2026-10-12", weightKg: 79.1 },
];

/**
 * Ajustes → Tu cuerpo y tu meta (fase 3a-5, ADR 0016).
 * El peso solo lo ve su dueño (RLS) y nunca se envía a un modelo de IA.
 */
export default async function BodyPage() {
  const preview = !isSupabaseConfigured();
  let profile = PREVIEW_PROFILE;
  let weights = PREVIEW_WEIGHTS;
  let today = todayIn(null);
  let loadError = false;

  if (!preview) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    const [profileRes, weightsRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("timezone, setup_completed_at, target_days_per_week, height_cm, weigh_reminder")
        .eq("id", user.id)
        .single(),
      supabase
        .from("body_weights")
        .select("id, measured_on, weight_kg")
        .order("measured_on", { ascending: false })
        .limit(HISTORY_ROWS),
    ]);
    if (profileRes.data && !profileRes.data.setup_completed_at) redirect("/configuracion");
    // Si algo falla, no se muestra el formulario: guardar valores por defecto pisaría los reales.
    loadError = Boolean(profileRes.error || weightsRes.error || !profileRes.data);
    if (loadError) console.error("[cuerpo] error al cargar", (profileRes.error ?? weightsRes.error)?.code);
    today = todayIn(profileRes.data?.timezone);
    profile = {
      targetDays: profileRes.data?.target_days_per_week ?? 3,
      heightCm: profileRes.data?.height_cm ?? null,
      reminder: profileRes.data?.weigh_reminder ?? true,
    };
    weights = (weightsRes.data ?? []).map((w) => ({
      id: w.id as number,
      measuredOn: w.measured_on as string,
      weightKg: Number(w.weight_kg),
    }));
  }

  return (
    <div data-sport="swimming" className="min-h-dvh bg-page text-ink">
      <main className="mx-auto max-w-[430px] px-6 pb-28 pt-12">
        <Link href="/configuracion" className="inline-flex h-11 items-center text-sm font-semibold underline-offset-4 hover:underline">
          Volver a Ajustes
        </Link>
        <h1 className="mt-2 font-display text-[40px] font-extrabold leading-none">Tu cuerpo y tu meta</h1>

        {loadError ? (
          <p className="mt-6 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line" role="alert">
            No se pudieron cargar tus datos. Recarga la página antes de hacer cambios.
          </p>
        ) : (
          <>
            <section className="mt-8 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line" aria-label="Meta y estatura">
              <ProfileForm initial={profile} />
            </section>

            <section className="mt-10" aria-labelledby="weight-title">
              <h2 id="weight-title" className="font-display text-[26px] font-extrabold leading-none">
                Peso
              </h2>
              <p className="mt-2 text-[15px] leading-[1.45] text-muted">
                Con tu peso, la app podrá estimar la energía que gastas en cada sesión; esa parte llega en una próxima
                versión y, por ahora, solo se guarda. Es opcional, solo lo ves tú y nunca se envía a una IA. La estatura
                tampoco entra todavía en ningún cálculo.
              </p>
              <div className="mt-4 rounded-[18px] bg-white p-4 ring-[1.5px] ring-line">
                <WeightForm today={today} minDate={addDays(today, -MAX_WEIGHT_BACKDATE_DAYS)} />
              </div>

              <WeightHistory rows={weights} disabled={preview} />
            </section>
          </>
        )}
        {preview && <p className="mt-6 text-center text-xs text-muted">Vista previa con datos de ejemplo.</p>}
      </main>
      <BottomNav />
    </div>
  );
}
