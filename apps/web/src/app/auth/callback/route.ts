import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Google (vía Supabase) vuelve aquí con `?code=...` después de iniciar sesión.
 * Se cambia ese código por una sesión (cookies) y se entra a la app.
 * Flujo PKCE: el código solo es válido en el navegador donde se inició el login.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/`);
  }

  return NextResponse.redirect(`${origin}/login?error=link`);
}
