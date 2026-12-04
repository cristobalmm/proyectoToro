import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/** ¿Está la secret key disponible? (solo existe en el servidor) */
export function hasSecretKey(): boolean {
  return Boolean(process.env.SUPABASE_SECRET_KEY);
}

/**
 * Cliente con la SECRET key (rol service_role): salta RLS.
 * Solo para operaciones del servidor que el usuario no puede hacer directo, como guardar planes
 * ya validados por @coach/core. `server-only` hace fallar el build si se importa en el navegador.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Falta SUPABASE_SECRET_KEY");
  return createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
