import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runMorning } from "@/lib/push/morning-run";
import { isPushConfigured } from "@/lib/push/send";
import { hasSecretKey } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
/** Segundos que Vercel le da a la tarea. */
export const maxDuration = 60;

/**
 * GET /api/cron/morning — la llama Vercel cada mañana (vercel.json) con `Authorization: Bearer $CRON_SECRET`.
 * Sin ese secreto responde 401 (falla cerrado si no está configurado). ADR 0024, 4c.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured() || !hasSecretKey() || !isPushConfigured()) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  try {
    const summary = await runMorning();
    console.log("[morning]", JSON.stringify(summary));
    return NextResponse.json(summary);
  } catch (e) {
    console.error("[morning] falló", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
