import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — verifica que la app responde y si la base de datos es alcanzable.
 * Útil para comprobar cada deploy en Vercel.
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ app: "ok", database: "not_configured" });
  }

  const supabase = await createClient();
  // `sports` es una tabla de catálogo con datos semilla (migración 0001).
  const { error } = await supabase.from("sports").select("id", { head: true, count: "exact" });

  return NextResponse.json(
    { app: "ok", database: error ? "error" : "ok", ...(error && { detail: error.message }) },
    { status: error ? 503 : 200 },
  );
}
