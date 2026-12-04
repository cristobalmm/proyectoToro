import { redirect } from "next/navigation";
import { AccountMenu } from "@/components/account/AccountMenu";
import { TodayView } from "@/components/today/TodayView";
import { isSupabaseConfigured } from "@/lib/env";
import { MOCK_WEEKS } from "@/lib/mock-week";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ demo?: string }>;
};

/**
 * Pantalla Hoy.
 * Fase 1a: ya exige sesión (middleware) y saluda con el perfil real, leído con RLS.
 * La semana sigue siendo de ejemplo hasta la fase 1c. `?demo=tennis` muestra la semana de tenis.
 */
export default async function Home({ searchParams }: Props) {
  const { demo } = await searchParams;
  const week = demo === "tennis" ? MOCK_WEEKS.tennis : MOCK_WEEKS.swimming;

  let account = null;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      // RLS garantiza que esta consulta solo puede devolver el perfil del usuario actual.
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, setup_completed_at")
        .eq("id", user.id)
        .single();
      // Primera vez: antes de ver la semana, hay que armarla.
      if (profile && !profile.setup_completed_at) redirect("/configuracion");
      account = <AccountMenu name={profile?.display_name ?? user.email ?? ""} />;
    }
  }

  return <TodayView week={week} dateLabel="Viernes 4 de diciembre" account={account} />;
}
