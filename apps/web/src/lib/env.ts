// Lectura centralizada de variables de entorno.
// Las públicas (NEXT_PUBLIC_*) llegan al navegador; el resto SOLO existe en el servidor.

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  // Publishable key (sb_publishable_...): reemplaza a la antigua "anon key". Segura en el navegador; RLS protege los datos.
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};

export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabasePublishableKey);
}
