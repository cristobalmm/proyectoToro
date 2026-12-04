import "server-only";
import { addDays, normalizeTitle, weekStartOf, type CalendarKind, type CalendarRule, type EventCategory } from "@coach/core";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, hasCalendarKey, titleHash } from "./crypto";
import { fetchIcs } from "./fetch-ics";
import { parseIcs } from "./ics";
import { zonedToInstant } from "./local";
import { buildRows, diffEvents, errorCode, isDue, type ConnectionState } from "./sync-logic";

type Admin = ReturnType<typeof createAdminClient>;
type Connection = ConnectionState & { id: number; kind: CalendarKind; encrypted_secret: string };

/**
 * Lee los calendarios del usuario que estén desactualizados (ADR 0013), clasifica los eventos de la semana
 * actual y la siguiente, y los guarda (solo inicio, fin, categoría y un hash del título: ADR 0003).
 * Si algo relevante para el plan cambió, la RPC marca `profiles.calendar_changed_at` y `ensureWeekPlan` replanifica.
 * Un calendario que falla se registra con un código y se reintenta con espera creciente: nunca bloquea la app.
 */
export type SyncOutcome = "synced" | "failed" | "skipped";

export async function syncCalendars(
  userId: string,
  today: string,
  tz: string,
  opts: { force?: boolean; onlyId?: number } = {},
): Promise<Record<number, SyncOutcome>> {
  const outcomes: Record<number, SyncOutcome> = {};
  if (!hasCalendarKey()) return outcomes;
  const admin = createAdminClient();

  const conns = await admin
    .from("calendar_connections")
    .select("id, kind, encrypted_secret, last_synced_at, last_attempt_at, fail_count")
    .eq("user_id", userId);
  if (conns.error) throw conns.error;
  const now = Date.now();
  const all = ((conns.data ?? []) as Connection[]).filter((c) => opts.onlyId === undefined || c.id === opts.onlyId);
  for (const c of all) outcomes[c.id] = "skipped";
  const due = all.filter((c) => isDue(c, now, opts.force));
  if (due.length === 0) return outcomes;

  const rulesRes = await admin.from("calendar_rules").select("title_pattern, category").eq("user_id", userId);
  if (rulesRes.error) throw rulesRes.error;
  const rules: CalendarRule[] = (rulesRes.data ?? []).map((r) => ({ pattern: r.title_pattern, category: r.category as EventCategory }));

  const weekStart = weekStartOf(today);
  const window = {
    // Desde el domingo anterior (el día antes de un examen el lunes) hasta el fin de la semana siguiente.
    from: zonedToInstant(addDays(weekStart, -1), 0, tz),
    to: zonedToInstant(addDays(weekStart, 14), 0, tz),
    // Lo que puede cambiar el plan de esta semana: de hoy al lunes siguiente.
    relFrom: zonedToInstant(today, 0, tz),
    relTo: zonedToInstant(addDays(weekStart, 8), 0, tz),
  };

  await Promise.all(
    due.map(async (c) => {
      // Candado optimista: si otra pestaña tomó esta conexión hace menos de un minuto, no se repite el trabajo.
      const claimed = await admin
        .from("calendar_connections")
        .update({ last_attempt_at: new Date().toISOString() })
        .eq("id", c.id)
        .or(`last_attempt_at.is.null,last_attempt_at.lt.${new Date(now - 60_000).toISOString()}`)
        .select("id");
      if (claimed.error || (claimed.data ?? []).length === 0) return;
      try {
        await syncOne(admin, userId, c, rules, window, tz);
        outcomes[c.id] = "synced";
      } catch (e) {
        outcomes[c.id] = "failed";
        const code = errorCode(e);
        console.error(`[calendar] conexión ${c.id}: ${code}`);
        await admin.from("calendar_connections").update({ fail_count: c.fail_count + 1, last_error: code }).eq("id", c.id);
      }
    }),
  );
  return outcomes;
}

async function syncOne(
  admin: Admin,
  userId: string,
  conn: Connection,
  rules: CalendarRule[],
  w: { from: Date; to: Date; relFrom: Date; relTo: Date },
  tz: string,
): Promise<void> {
  const text = await fetchIcs(decryptSecret(conn.encrypted_secret, userId));
  let occurrences;
  try {
    // Con margen; buildRows filtra con el mismo criterio que la RPC usa para borrar.
    occurrences = parseIcs(text, new Date(w.from.getTime() - 864e5), new Date(w.to.getTime() + 864e5), tz);
  } catch {
    // El mensaje de ical.js incluye líneas del archivo (títulos): no se propaga.
    throw new Error("ics_parse_error");
  }

  const existing = await admin
    .from("calendar_events")
    .select("event_id, starts_at, ends_at, category, overridden")
    .eq("user_id", userId)
    .eq("connection_id", conn.id)
    .lt("starts_at", w.to.toISOString())
    .gt("ends_at", w.from.toISOString());
  if (existing.error) throw existing.error;
  const before = existing.data ?? [];
  const overrides = new Map(before.filter((e) => e.overridden).map((e) => [e.event_id as string, e.category as EventCategory]));

  const rows = buildRows(occurrences, {
    connectionId: conn.id,
    kind: conn.kind,
    rules,
    overrides,
    from: w.from,
    to: w.to,
    hashTitle: (t) => titleHash(normalizeTitle(t)),
    now: new Date().toISOString(),
  });
  const diff = diffEvents(before, rows, w.relFrom, w.relTo);

  if (diff.any) {
    const r = await admin.rpc("replace_calendar_events", {
      p_user: userId,
      p_connection: conn.id,
      p_from: w.from.toISOString(),
      p_to: w.to.toISOString(),
      p_rows: rows,
      p_relevant_change: diff.relevant,
    });
    if (r.error) throw new Error("ics_save_failed");
  } else {
    const u = await admin
      .from("calendar_connections")
      .update({ last_synced_at: new Date().toISOString(), fail_count: 0, last_error: null })
      .eq("id", conn.id);
    if (u.error) throw new Error("ics_save_failed");
  }
}
