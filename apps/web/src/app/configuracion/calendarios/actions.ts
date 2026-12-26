"use server";

import { suggestKind, type CalendarKind } from "@coach/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { decryptSecret, encryptSecret, hasCalendarKey } from "@/lib/calendar/crypto";
import { fetchIcs } from "@/lib/calendar/fetch-ics";
import { calendarName, parseIcs } from "@/lib/calendar/ics";
import { MAX_CALENDARS, icsErrorMessage, isCalendarKind, parseCalendarInput, pickLabel, type CalendarField } from "@/lib/calendar/input";
import { syncCalendars } from "@/lib/calendar/sync";
import { errorCode } from "@/lib/calendar/sync-logic";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { replanWeek } from "@/lib/plan/plan-service";
import { allowAttempt } from "@/lib/rate-limit";
import { createAdminClient, hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Nunca incluye el link: el navegador ya lo tiene en su campo y no debe volver desde el servidor. */
export type AddCalendarState = {
  ok?: boolean;
  /** El calendario quedó leído y el plan rehecho; si es false, se completará solo más tarde. */
  applied?: boolean;
  /** Con qué nombre y tipo quedó. */
  added?: { label: string; kind: CalendarKind };
  errors?: Partial<Record<CalendarField, string>>;
  formError?: string;
  /** Cambia en cada respuesta, para que el formulario sepa que llegó una nueva. */
  at?: number;
};
export type RowState = { error?: string; notice?: string; at?: number };

const PATH = "/configuracion/calendarios";
const LIMIT_ERROR = "Probaste muchos links en poco tiempo. Espera hasta una hora y vuelve a intentarlo.";

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("timezone, setup_completed_at").eq("id", user.id).single();
  if (!profile?.setup_completed_at) redirect("/configuracion");
  const tz: string = profile.timezone || "America/Santiago";
  return { supabase, user, tz, today: todayIn(tz) };
}

/**
 * Lee SOLO el calendario afectado y rehace el plan desde hoy.
 * Devuelve si quedó aplicado; si no, el cambio ya está guardado y se completará en la próxima lectura.
 */
async function applyChange(userId: string, today: string, tz: string, connectionId?: number): Promise<boolean> {
  let applied = true;
  try {
    if (connectionId !== undefined) {
      const outcome = await syncCalendars(userId, today, tz, { force: true, onlyId: connectionId });
      applied = outcome[connectionId] === "synced";
    }
    // Directo (sin comparar relojes): el plan se rehace con los eventos que hay ahora.
    await replanWeek(userId, today, "calendar_changed");
  } catch (e) {
    console.error("[calendarios] no se pudo actualizar el plan", e instanceof Error ? e.message : e);
    applied = false;
  }
  revalidatePath(PATH);
  revalidatePath("/");
  return applied;
}

/**
 * Conecta un calendario: valida, revisa límite y nombre ANTES de salir a internet, PRUEBA el link,
 * lo cifra amarrado al usuario y lo guarda con la secret key (el usuario no puede escribir el secreto).
 */
export async function addCalendar(_prev: AddCalendarState, formData: FormData): Promise<AddCalendarState> {
  const at = Date.now();
  if (!isSupabaseConfigured() || !hasSecretKey()) return { formError: "Vista previa: conecta Supabase para guardar.", at };
  if (!hasCalendarKey()) return { formError: "Falta configurar CALENDAR_ENCRYPTION_KEY en el servidor.", at };

  const input = parseCalendarInput({ label: formData.get("label"), kind: formData.get("kind"), url: formData.get("url") });
  if (!input.ok) return { errors: Object.fromEntries(input.errors.map((e) => [e.field, e.message])), at };

  const { user, tz, today } = await currentUser();
  const admin = createAdminClient();

  const existing = await admin.from("calendar_connections").select("label, encrypted_secret").eq("user_id", user.id);
  if (existing.error) return { formError: "No se pudo guardar. Inténtalo de nuevo.", at };
  if ((existing.data ?? []).length >= MAX_CALENDARS) return { formError: `Puedes conectar hasta ${MAX_CALENDARS} calendarios.`, at };
  const same = (existing.data ?? []).find((c) => opensTo(c.encrypted_secret as string, user.id, input.value.url));
  if (same) return { errors: { url: `Ese calendario ya está conectado: “${same.label}”.` }, at };
  const taken = (existing.data ?? []).map((c) => c.label as string);
  if (input.value.label && taken.some((t) => t.toLowerCase() === input.value.label!.toLowerCase())) {
    return { errors: { label: "Ya tienes un calendario con ese nombre." }, at };
  }

  // Cada prueba sale a internet desde el servidor: se limita por cuenta (ADR 0042).
  if (!(await allowAttempt("calendar_link", user.id))) return { formError: LIMIT_ERROR, at };

  // Prueba del link: descargar y leer una semana. De paso, el nombre que trae el calendario.
  let ownName = "";
  try {
    const text = await fetchIcs(input.value.url);
    try {
      parseIcs(text, new Date(), new Date(Date.now() + 7 * 864e5), tz);
      ownName = calendarName(text);
    } catch {
      throw new Error("ics_parse_error");
    }
  } catch (e) {
    return { errors: { url: icsErrorMessage(errorCode(e)) }, at };
  }
  const label = input.value.label ?? pickLabel(ownName, input.value.provider, taken);
  const kind = input.value.kind ?? suggestKind(input.value.label ?? ownName);

  const { data, error } = await admin
    .from("calendar_connections")
    .insert({
      user_id: user.id,
      provider: "ics",
      label,
      kind,
      encrypted_secret: encryptSecret(input.value.url, user.id),
    })
    .select("id")
    .single();
  if (error || !data) {
    if (error?.code === "23505") return { errors: { label: "Ya tienes un calendario con ese nombre." }, at };
    console.error("[calendarios] insert", error?.code);
    return { formError: "No se pudo guardar. Inténtalo de nuevo.", at };
  }

  const applied = await applyChange(user.id, today, tz, data.id as number);
  return { ok: true, applied, added: { label, kind }, at };
}

/** ¿El link guardado es este mismo? Uno ilegible cuenta como distinto. */
function opensTo(secret: string, userId: string, url: string): boolean {
  try {
    return decryptSecret(secret, userId) === url;
  } catch {
    return false;
  }
}

function parseId(v: FormDataEntryValue | null): number | null {
  const id = Number(v);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Cambia el tipo (RLS + permiso por columna: el usuario solo puede tocar `kind` de sus calendarios). */
export async function changeKind(_prev: RowState, formData: FormData): Promise<RowState> {
  const at = Date.now();
  if (!isSupabaseConfigured() || !hasSecretKey()) return { error: "Vista previa.", at };
  const id = parseId(formData.get("id"));
  const kind = formData.get("kind");
  if (id === null || !isCalendarKind(kind)) return { error: "Datos inválidos.", at };

  const { supabase, user, tz, today } = await currentUser();
  const current = await supabase.from("calendar_connections").select("kind").eq("id", id).maybeSingle();
  if (current.error || !current.data) return { error: "No se pudo cambiar el tipo.", at };
  if (current.data.kind === kind) return { at };

  // Cambiar el tipo vuelve a descargar el calendario: cuenta en el mismo límite.
  if (!(await allowAttempt("calendar_link", user.id))) {
    return { error: "Hiciste muchos cambios en poco tiempo. Espera hasta una hora y vuelve a intentarlo.", at };
  }

  const { data, error } = await supabase.from("calendar_connections").update({ kind }).eq("id", id).select("id");
  if (error || !data?.length) return { error: "No se pudo cambiar el tipo.", at };

  // Con otro tipo los eventos se clasifican distinto: se vuelve a leer este calendario ahora
  // (se libera el candado de 60 s; si el link está fallando, se respeta la espera).
  const reset = await createAdminClient()
    .from("calendar_connections")
    .update({ last_synced_at: null, last_attempt_at: null })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("fail_count", 0);
  if (reset.error) console.error("[calendarios] reset", reset.error.code);

  const applied = await applyChange(user.id, today, tz, id);
  return { at, notice: applied ? "Listo: tu plan ya usa el nuevo tipo." : "Guardado. Se aplicará a tu plan en la próxima lectura del calendario." };
}

/** Quita un calendario: se borran también sus eventos (on delete cascade) y el plan se rehace. */
export async function removeCalendar(_prev: RowState, formData: FormData): Promise<RowState> {
  const at = Date.now();
  if (!isSupabaseConfigured() || !hasSecretKey()) return { error: "Vista previa.", at };
  const id = parseId(formData.get("id"));
  if (id === null) return { error: "Datos inválidos.", at };

  const { user, tz, today } = await currentUser();
  const { data, error } = await createAdminClient()
    .from("calendar_connections")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error || !data?.length) return { error: "No se pudo quitar el calendario.", at };

  // Sin descargas: basta con rehacer el plan sin esos eventos.
  await applyChange(user.id, today, tz);
  return { at };
}
