import { FIXED_DURATION_SPORTS, LOW_IMPACT_SPORTS, MUSCLE_GROUPS, roundedSpikeCap, spikeCap, type MuscleGroup, type PlanReason } from "@coach/core";
import { musclesText } from "./muscle-text";

const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"];
const SPORT_CODES = new Set(["focus", "rotation", "only_sport", "place", "place_shift", "plan_b", "no_plan_b", "strength", "variety", "no_time", "routine"]);
const PLAIN_CODES = new Set(["spread", "available", "hard", "recovery", "moderate", "zone", "exam_week", "starting"]);
const isPosInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0 && x <= 600;

/** Lee las razones guardadas (jsonb): descarta lo que no reconoce en vez de mostrar algo inventado. */
export function parseReasons(raw: unknown): PlanReason[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PlanReason[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    if (typeof x.code !== "string") continue;
    if (PLAIN_CODES.has(x.code)) out.push({ code: x.code } as PlanReason);
    else if (SPORT_CODES.has(x.code) && typeof x.sportId === "string" && x.sportId) out.push({ code: x.code, sportId: x.sportId } as PlanReason);
    else if (x.code === "muscles" && typeof x.sportId === "string" && x.sportId && Array.isArray(x.groups)) {
      const groups = MUSCLE_GROUPS.filter((g): g is MuscleGroup => (x.groups as unknown[]).includes(g));
      if (groups.length) out.push({ code: "muscles", sportId: x.sportId, groups });
    } else if (x.code === "routine_moved" && typeof x.sportId === "string" && x.sportId && Number.isInteger(x.weekday) && (x.weekday as number) >= 0 && (x.weekday as number) <= 6)
      out.push({ code: "routine_moved", sportId: x.sportId, weekday: x.weekday as number });
    else if (x.code === "resume" && typeof x.sportId === "string" && x.sportId && Number.isInteger(x.days) && (x.days as number) >= 14 && (x.days as number) <= 3650)
      out.push({ code: "resume", sportId: x.sportId, days: x.days as number });
    else if (x.code === "long" && isPosInt(x.typicalMin) && isPosInt(x.durationMin)) out.push({ code: "long", typicalMin: x.typicalMin, durationMin: x.durationMin });
    else if (x.code === "capped" && isPosInt(x.recentMaxMin) && isPosInt(x.durationMin))
      out.push({ code: "capped", recentMaxMin: x.recentMaxMin, durationMin: x.durationMin, ...(isPosInt(x.roomMin) ? { roomMin: x.roomMin } : {}) });
    else if (x.code === "fits" && typeof x.freeMin === "number" && Number.isInteger(x.freeMin) && x.freeMin > 0 && x.freeMin <= 1440)
      out.push({ code: "fits", freeMin: x.freeMin });
    else if (x.code === "stretch" && isPosInt(x.recentMaxMin) && isPosInt(x.maxMin)) out.push({ code: "stretch", recentMaxMin: x.recentMaxMin, maxMin: x.maxMin });
  }
  return out.length ? out : null;
}

/**
 * Una línea en español por razón (ADR 0021). `name` da el nombre del deporte; `canStretch`, si tiene sentido decir
 * hasta dónde alargarla (no en una sesión ya resuelta ni en una de recuperación); `sportId`, el deporte de la sesión
 * (su tope depende de él, ADR 0037).
 */
export function reasonText(r: PlanReason, name: (sportId: string) => string, canStretch = true, sportId?: string): string {
  switch (r.code) {
    case "routine":
      return `${name(r.sportId)} es lo que tienes este día en tu plan fijo.`;
    case "routine_moved":
      return `Es la sesión de ${name(r.sportId).toLocaleLowerCase("es-CL")} de tu plan fijo que va los ${WEEKDAYS[r.weekday]}: esta semana no quedó en su día, así que buscamos otro de tus horarios.`;
    case "spread":
      return "Se eligió entre tus horarios disponibles sin pegarlo a otra sesión de la semana.";
    case "available":
      return "Es uno de tus horarios disponibles; con tu meta y tus horarios, quedó al lado de otra sesión.";
    case "focus":
      return `${name(r.sportId)} es tu deporte foco: el motor le da la mayoría de las sesiones nuevas.`;
    case "rotation":
      return `Turno de ${name(r.sportId).toLocaleLowerCase("es-CL")}: tus otros deportes se van turnando.`;
    case "only_sport":
      return `${name(r.sportId)} es tu único deporte configurado.`;
    case "place":
      return `Ese día estás fuera y tu deporte previsto necesita un lugar que no hay: ${name(r.sportId).toLocaleLowerCase("es-CL")} sí se puede.`;
    case "place_shift":
      return `${name(r.sportId)} quedó este día porque otro día estás fuera sin el lugar de tu deporte previsto, y el motor reacomodó la semana.`;
    case "plan_b":
      return `Va con plan B: el fútbol depende de juntar gente; si no se arma, ${name(r.sportId).toLocaleLowerCase("es-CL")} cuenta igual para tu semana.`;
    case "no_plan_b":
      return `Ese día el fútbol no tenía un plan B posible (sin compañero ni lugar especial), así que va ${name(r.sportId).toLocaleLowerCase("es-CL")}.`;
    case "no_time":
      return `Ese día no tenías un hueco para un partido completo, así que va ${name(r.sportId).toLocaleLowerCase("es-CL")}.`;
    case "exam_week":
      return "Tienes un examen esta semana: hasta ese día el plan baja la carga y no pone nada exigente.";
    case "fits":
      return `Dura menos que lo habitual para caber en tu horario: ese día tu hueco libre más largo es de ${r.freeMin} min.`;
    case "resume":
      return `Al armar la semana llevabas ${r.days} días sin ${name(r.sportId).toLocaleLowerCase("es-CL")}: este turno es para retomar ese deporte y no perder lo ganado en él (técnica y músculos propios).`;
    case "strength":
      return `${name(r.sportId)} para tener 1 día de fuerza esta semana (la OMS recomienda 2).`;
    case "variety":
      return `Turno de ${name(r.sportId).toLocaleLowerCase("es-CL")} para variar: la variedad ayuda a sostener el hábito.`;
    case "muscles":
      return `Elegimos ${name(r.sportId).toLocaleLowerCase("es-CL")} por los músculos: carga ${musclesText(r.groups)}, y eso no aparece como foco en tus registros de los 7 días anteriores ni en el resto de la semana. No contamos las sesiones de fuerza sin ejercicios anotados.`;
    case "zone":
      return "Reordenamos la semana para repetir menos los mismos músculos en días seguidos. Es un criterio práctico, no una regla con estudios.";
    case "hard":
      return "Exigente: como máximo 1 de cada 3 sesiones y nunca dos días seguidos.";
    case "recovery":
      return "Suave porque viene justo después de una sesión exigente.";
    case "moderate":
      return "Moderada: la mayoría de las sesiones van a esta intensidad.";
    case "starting":
      return "Suave porque recién empiezas: primero la costumbre, después la intensidad. Cuando lleves unas semanas seguidas cumpliendo, el plan empieza a subir solo.";
    case "long":
      return `Tu sesión larga de la semana: ${r.durationMin} min en vez de tus ${r.typicalMin} habituales, para progresar de a poco.`;
    case "capped":
      return cappedText(r, canStretch, sportId);
    case "stretch":
      return `Si ese día andas bien, puedes llegar a ${r.maxMin} min: tu sesión más larga de este deporte en los últimos 30 días fue de ${r.recentMaxMin} min. Al registrar una más larga, sube tu tope para las próximas.`;
  }
}

/**
 * Por qué dura menos que lo habitual (ADR 0026). Si el redondeo deja la sesión sin crecer, dice hasta dónde puedes
 * llegar: sin eso, con sesiones cortas el tope no subiría nunca.
 */
function cappedText(r: Extract<PlanReason, { code: "capped" }>, canStretch: boolean, sportId?: string): string {
  const { recentMaxMin, durationMin } = r;
  // Un plan guardado antes del ADR 0037 se calculó con +10% para todos los deportes: se explica con ese tope.
  const own = sportId !== undefined && durationMin >= roundedSpikeCap(recentMaxMin, sportId) ? sportId : undefined;
  const cap = spikeCap(recentMaxMin, own);
  const limit = own && LOW_IMPACT_SPORTS.includes(own) ? "subir de a poco" : "no pasarla por más de 10%";
  const why = `tu sesión más larga de este deporte en los últimos 30 días fue de ${recentMaxMin} min, y conviene ${limit}`;
  // Sin redondeo de por medio (o un plan guardado antes del ADR 0026): la duración es el tope.
  if (durationMin >= cap) return `${durationMin} min y no más: ${why}.`;
  const rounded = `${durationMin} min: ${why} (${cap} min). Lo redondeamos hacia abajo.`;
  // No se invita a alargar un partido (ADR 0037) ni a pasarse del hueco del día (ADR 0038).
  const reach = Math.min(cap, r.roomMin ?? cap);
  const canGrow = canStretch && !(sportId && FIXED_DURATION_SPORTS.includes(sportId));
  return canGrow && durationMin <= recentMaxMin && reach > recentMaxMin
    ? `${rounded} Si ese día andas bien, puedes llegar a ${reach}: al registrar una más larga, sube tu tope para las próximas.`
    : rounded;
}

/** ¿Tiene sentido invitar a alargarla? Solo pendientes desde hoy, y nunca las suaves (el motor las pone para recuperar). */
export function canStretchSession(s: { status: string; date: string; intensity: string }, today: string): boolean {
  return s.status === "pending" && s.date >= today && s.intensity !== "easy";
}

/**
 * Qué mostrar en "¿Por qué esta sesión?": las razones guardadas o, sin ellas, la verdad de por qué no hay
 * (sesión tuya o de un plan anterior a las explicaciones). Nunca se reconstruyen razones después.
 */
export function whyLines(reasons: PlanReason[] | null | undefined, editedByUser: boolean, name: (sportId: string) => string, canStretch = true, sportId?: string): string[] {
  if (editedByUser) return ["La editaste tú: el motor la conserva tal cual y no tiene razones propias."];
  if (!reasons || reasons.length === 0) return ["Esta sesión es de un plan anterior a las explicaciones: el motor no guardó por qué la puso."];
  return reasons.filter((r) => r.code !== "stretch" || canStretch).map((r) => reasonText(r, name, canStretch, sportId));
}
