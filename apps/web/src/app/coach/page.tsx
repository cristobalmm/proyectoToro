import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CoachChat } from "@/components/coach/CoachChat";
import { BottomNav } from "@/components/nav/BottomNav";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { THEME_COOKIE, themeFromCookie } from "@/lib/theme-cookie";

export const metadata = { title: "Coach — proyectoToro" };

/** Chat del coach (ADR 0023). Toma el color del último deporte que viste, como la pantalla de carga. */
export default async function CoachPage() {
  let name: string | null = null;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
    name = (profile?.display_name as string | null) ?? null;
  }
  const theme = themeFromCookie((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div data-sport={theme} className="min-h-dvh bg-page text-ink">
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col px-6 pb-[calc(68px+env(safe-area-inset-bottom))] pt-12">
        <h1 className="mb-4 font-display text-[34px] font-extrabold leading-none">Coach</h1>
        <CoachChat name={name} />
      </main>
      <BottomNav />
    </div>
  );
}
