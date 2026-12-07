"use server";

import {
  parseHeight,
  parseTargetDays,
  parseWeight,
  snoozeUntil,
  validateMeasuredOn,
  WEIGH_SNOOZE_DAYS,
  type BodyIssue,
} from "@coach/core";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { WEIGH_SNOOZE_COOKIE, snoozeCookieValue } from "@/lib/body/snooze";
import { createClient } from "@/lib/supabase/server";

export type FieldErrors = Partial<Record<BodyIssue["field"], string>>;
export type BodyFormState = { ok?: boolean; errors?: FieldErrors; formError?: string; notice?: string; at?: number };

const PATH = "/configuracion/cuerpo";
const PREVIEW_ERROR = "Vista previa: conecta Supabase para guardar.";

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile, error } = await supabase.from("profiles").select("timezone").eq("id", user.id).single();
  if (error) console.error("[cuerpo] no se pudo leer la zona horaria; se usa la de Chile", error.code);
  return { supabase, user, today: todayIn(profile?.timezone) };
}

/** Meta de días, estatura y recordatorio. Todo lo que llega del navegador se vuelve a validar aquí. */
export async function saveBodyProfile(_prev: BodyFormState, formData: FormData): Promise<BodyFormState> {
  const target = parseTargetDays(formData.get("targetDays"));
  const height = parseHeight(formData.get("height"));
  const errors: FieldErrors = {};
  if (!target.ok) errors.targetDays = target.issue.message;
  if (!height.ok) errors.height = height.issue.message;
  if (!target.ok || !height.ok) return { errors, at: Date.now() };
  if (!isSupabaseConfigured()) return { formError: PREVIEW_ERROR, at: Date.now() };

  const { supabase, user } = await currentUser();
  // Solo estas tres columnas tienen GRANT de update para el usuario (migración 0013).
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      target_days_per_week: target.value,
      height_cm: height.value,
      weigh_reminder: formData.get("reminder") === "on",
    })
    .eq("id", user.id)
    .select("id");
  // PostgREST responde "ok" aunque no cambie ninguna fila: se verifica que algo se haya guardado.
  if (error || !updated?.length) {
    console.error("[cuerpo] no se pudo guardar el perfil", error?.code ?? "0 filas");
    return { formError: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.", at: Date.now() };
  }
  revalidatePath("/");
  revalidatePath(PATH);
  return { ok: true, notice: "Guardado.", at: Date.now() };
}

/** Registra un peso. Si ya había uno ese día, lo reemplaza (uno por día). */
export async function addWeight(_prev: BodyFormState, formData: FormData): Promise<BodyFormState> {
  const ctx = isSupabaseConfigured() ? await currentUser() : null;
  const today = ctx?.today ?? todayIn(null);
  const weight = parseWeight(formData.get("weight"));
  // La fecha se valida contra el "hoy" del usuario calculado en el servidor, no el del navegador.
  const date = validateMeasuredOn(formData.get("date"), today);
  const errors: FieldErrors = {};
  if (!weight.ok) errors.weight = weight.issue.message;
  if (!date.ok) errors.date = date.issue.message;
  if (!weight.ok || !date.ok) return { errors, at: Date.now() };
  if (!ctx) return { formError: PREVIEW_ERROR, at: Date.now() };
  const { supabase, user } = ctx;

  const { error } = await supabase
    .from("body_weights")
    .insert({ user_id: user.id, measured_on: date.value, weight_kg: weight.value });

  let replaced = false;
  if (error?.code === "23505") {
    // Ya había un peso ese día. El usuario solo puede actualizar weight_kg (GRANT de 0013), así que no se usa upsert.
    const upd = await supabase
      .from("body_weights")
      .update({ weight_kg: weight.value })
      .eq("user_id", user.id)
      .eq("measured_on", date.value)
      .select("id");
    if (upd.error || !upd.data?.length) {
      console.error("[cuerpo] no se pudo actualizar el peso", upd.error?.code ?? "0 filas");
      return { formError: "No se pudo guardar el peso. Inténtalo de nuevo.", at: Date.now() };
    }
    replaced = true;
  } else if (error) {
    console.error("[cuerpo] no se pudo guardar el peso", error.code);
    return { formError: "No se pudo guardar el peso. Inténtalo de nuevo.", at: Date.now() };
  }

  revalidatePath("/");
  revalidatePath(PATH);
  return {
    ok: true,
    notice: replaced ? "Ya tenías un peso ese día: lo reemplazamos." : "Peso guardado.",
    at: Date.now(),
  };
}

export async function removeWeight(_prev: BodyFormState, formData: FormData): Promise<BodyFormState> {
  if (!isSupabaseConfigured()) return { formError: PREVIEW_ERROR, at: Date.now() };
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return { formError: "No se encontró ese registro.", at: Date.now() };

  const { supabase, user } = await currentUser();
  // RLS ya impide borrar pesos de otra persona; el filtro por usuario es una segunda barrera.
  const { data: deleted, error } = await supabase
    .from("body_weights")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error || !deleted?.length) {
    console.error("[cuerpo] no se pudo borrar el peso", error?.code ?? "0 filas");
    return { formError: "No se pudo borrar. Inténtalo de nuevo.", at: Date.now() };
  }
  revalidatePath("/");
  revalidatePath(PATH);
  return { ok: true, notice: "Peso borrado.", at: Date.now() };
}

/**
 * "Ahora no" en la tarjeta de pesaje: la oculta 7 días en este dispositivo.
 * Se guarda en una cookie (no en la base de datos) porque es solo una preferencia de pantalla.
 * No revalida Hoy: la tarjeta se oculta sola en el navegador y la cookie aplica en la próxima carga.
 */
export async function snoozeWeighReminder(): Promise<void> {
  if (!isSupabaseConfigured()) return; // Vista previa: solo se oculta en pantalla.
  const { user, today } = await currentUser();
  const jar = await cookies();
  jar.set(WEIGH_SNOOZE_COOKIE, snoozeCookieValue(user.id, snoozeUntil(today)), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: (WEIGH_SNOOZE_DAYS + 1) * 24 * 60 * 60,
  });
}
