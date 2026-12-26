import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { DeleteAccountForm } from "./DeleteAccountForm";

export const metadata = { title: "Borrar mi cuenta — proyectoToro" };

/** Ajustes → Borrar mi cuenta (ADR 0043). También la puede usar quien todavía no termina de configurar su semana. */
export default async function AccountPage() {
  let email: string | null = "persona@example.com";
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    email = user.email ?? null;
  }

  return (
    <div data-sport="swimming" className="min-h-dvh bg-page text-ink">
      <main className="mx-auto max-w-[430px] px-6 pb-16 pt-12">
        <Link href="/configuracion" className="inline-flex h-11 items-center text-sm font-semibold underline-offset-4 hover:underline">
          Volver a Ajustes
        </Link>
        <h1 className="mt-2 font-display text-[40px] font-extrabold leading-none">Borrar mi cuenta</h1>
        <div className="mt-4 flex flex-col gap-3 text-[15px] leading-[1.45]">
          {email && (
            <p>
              Vas a borrar la cuenta de <strong className="break-words">{email}</strong>.
            </p>
          )}
          <p>
            Se borran tus planes, todo lo que registraste, tus logros, tu peso y tus calendarios conectados. Tus calendarios
            de iCloud, Google u Outlook no cambian.
          </p>
          <p>
            <strong>No se puede deshacer ni recuperar.</strong> Si vuelves a entrar con Google, empiezas de cero.
          </p>
        </div>
        <DeleteAccountForm />
      </main>
    </div>
  );
}
