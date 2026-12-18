"use server";

import { isSupabaseConfigured } from "@/lib/env";
import { isPushConfigured, sendPush } from "@/lib/push/send";
import { parseSubscription } from "@/lib/push/subscription";
import { createAdminClient, hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PushActionResult = { ok: true; detail?: string } | { ok: false; error: string };

/** Suscripciones por persona: las más recientes (un teléfono, un computador…); las viejas se borran. */
const MAX_PER_USER = 5;

const SESSION_EXPIRED: PushActionResult = { ok: false, error: "Tu sesión expiró. Vuelve a iniciar sesión." };

/** Estas acciones las llama la tarjeta desde el navegador: sin sesión devuelven un error (no redirigen) para que
 *  la tarjeta pueda deshacer la suscripción del navegador. */
async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const unavailable = (): PushActionResult | null => {
  if (!isSupabaseConfigured() || !hasSecretKey()) return { ok: false, error: "Vista previa: conecta Supabase para activar avisos." };
  if (!isPushConfigured()) return { ok: false, error: "Los avisos todavía no están configurados en el servidor." };
  return null;
};

/**
 * Guarda la suscripción de este dispositivo a nombre de quien tiene la sesión (ADR 0024). Solo el servidor escribe
 * esta tabla (migración 0022). El endpoint es único: si el mismo teléfono estaba suscrito con otra cuenta, el upsert
 * lo reasigna (en un solo paso, sin carreras entre dos pestañas).
 */
export async function savePushSubscription(raw: unknown): Promise<PushActionResult> {
  const off = unavailable();
  if (off) return off;
  const sub = parseSubscription(raw);
  if (!sub) return { ok: false, error: "El navegador mandó una suscripción que no se reconoce." };
  const { user } = await currentUser();
  if (!user) return SESSION_EXPIRED;
  const admin = createAdminClient();
  const { error } = await admin
    .from("push_subscriptions")
    .upsert({ user_id: user.id, ...sub, updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
  if (error) {
    console.error("[push] guardar suscripción", error.message);
    return { ok: false, error: "No se pudieron activar los avisos. Inténtalo de nuevo." };
  }
  // Solo las más recientes por persona. Si falla, no importa: se corrige en el próximo guardado.
  const { data: rows, error: listError } = await admin
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false });
  const old = (rows ?? []).slice(MAX_PER_USER).map((r) => r.id);
  const { error: pruneError } = old.length ? await admin.from("push_subscriptions").delete().in("id", old) : { error: null };
  if (listError || pruneError) console.error("[push] podar suscripciones", (listError ?? pruneError)?.message);
  return { ok: true };
}

/** ¿Esta suscripción del navegador está a tu nombre? (RLS: solo ves las tuyas.) */
export async function isMyPushSubscription(endpoint: unknown): Promise<boolean> {
  if (!isSupabaseConfigured() || typeof endpoint !== "string" || endpoint.length > 1024) return false;
  const { supabase, user } = await currentUser();
  if (!user) return false;
  const { data } = await supabase.from("push_subscriptions").select("id").eq("user_id", user.id).eq("endpoint", endpoint).maybeSingle();
  return Boolean(data);
}

/** Borra la suscripción de este dispositivo (solo si es tuya: RLS). */
export async function deletePushSubscription(endpoint: unknown): Promise<PushActionResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Vista previa: conecta Supabase." };
  if (typeof endpoint !== "string" || endpoint.length > 1024) return { ok: false, error: "Datos inválidos." };
  const { supabase, user } = await currentUser();
  if (!user) return SESSION_EXPIRED;
  const { error } = await supabase.from("push_subscriptions").delete().eq("user_id", user.id).eq("endpoint", endpoint);
  return error ? { ok: false, error: "No se pudieron desactivar. Inténtalo de nuevo." } : { ok: true };
}

/** Manda un aviso de prueba a tus dispositivos. Borra los que el servicio dice que ya no existen. */
export async function sendTestPush(): Promise<PushActionResult> {
  const off = unavailable();
  if (off) return off;
  const { supabase, user } = await currentUser();
  if (!user) return SESSION_EXPIRED;
  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(MAX_PER_USER);
  if (error) return { ok: false, error: "No se pudo enviar la prueba. Inténtalo de nuevo." };
  if (!subs?.length) return { ok: false, error: "No hay dispositivos con avisos activados." };
  const results = await Promise.all(
    subs.map((s) =>
      sendPush(s, { title: "Toro", body: "Aviso de prueba: así te van a llegar los avisos del coach.", url: "/configuracion", tag: "test" }),
    ),
  );
  const gone = subs.filter((_, i) => results[i] === "gone").map((s) => s.id);
  // Son tuyas: se borran con tu sesión (RLS), sin la llave secreta.
  if (gone.length) {
    const { error: goneError } = await supabase.from("push_subscriptions").delete().eq("user_id", user.id).in("id", gone);
    if (goneError) console.error("[push] borrar suscripciones vencidas", goneError.message);
  }
  const ok = results.filter((r) => r === "ok").length;
  if (ok === 0) return { ok: false, error: "No se pudo entregar la prueba. Desactiva y vuelve a activar los avisos." };
  return { ok: true, detail: ok === 1 ? "Prueba enviada." : `Prueba enviada a ${ok} dispositivos.` };
}
