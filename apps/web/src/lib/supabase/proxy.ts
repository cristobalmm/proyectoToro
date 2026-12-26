import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, publicEnv } from "@/lib/env";

/**
 * Rutas que se pueden ver sin sesión.
 * `/api/` queda fuera del proxy: cada ruta de API valida su propia autorización
 * (sesión, o CRON_SECRET en los cron). Así un cron nunca recibe un redirect a /login.
 */
function isPublicPath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/privacidad" || pathname.startsWith("/auth/") || pathname.startsWith("/api/");
}

/**
 * Corre antes de cada página:
 * 1. Refresca la sesión de Supabase (renueva las cookies si el token está por vencer).
 * 2. Si no hay usuario y la ruta es privada, redirige a /login.
 */
export async function updateSession(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    // En producción, falla cerrado: una variable mal configurada no puede dejar la app sin login.
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("Configuración incompleta: faltan las variables de Supabase.", { status: 503 });
    }
    // En desarrollo, sin Supabase se puede ver la vista previa con datos de ejemplo.
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Importante: getUser() valida el token con Supabase. No usar getSession() para decidir acceso.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublicPath(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // Conserva las cookies que Supabase actualizó (ej. borrar una sesión inválida).
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return response;
}
