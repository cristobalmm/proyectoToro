// El aviso de la mañana (ADR 0024, 4c). Puro: decide qué decir con lo que hizo la tarea de la mañana.
import type { PushPayload } from "./send";

export interface MorningSession {
  sportName: string;
  durationMin: number;
  intensity: "easy" | "moderate" | "hard";
}

/**
 * Lo que hizo la tarea (no lo que hiciste tú en la app, eso ya lo viste):
 * - `new_week`: creó el plan de la semana (lunes, o primera vez);
 * - `changed`: rehízo el plan y cambió algo desde hoy (faltaste, entrenaste fuera del plan o cambió el calendario);
 * - `same`: el plan sigue igual.
 */
export type PlanChange = "new_week" | "changed" | "same";

export interface MorningDay {
  /** Sesiones de hoy que faltan por hacer. */
  pending: MorningSession[];
  /** ¿Hay sesiones de hoy ya registradas (o resueltas)? Así no se dice "descanso" si ya entrenaste. */
  resolvedToday: boolean;
  /** Deportes de ayer que quedaron sin marcar: se pregunta, no se asume que faltaste (ADR 0035). */
  unmarkedYesterday?: string[];
}

const INTENSITY: Record<MorningSession["intensity"], string> = { easy: "suave", moderate: "moderada", hard: "exigente" };

const sessionText = (s: MorningSession) => `${s.sportName}, ${s.durationMin} min`;

/** "¿Hiciste tenis ayer? Márcalo en la app." Solo acompaña a un aviso que ya se iba a mandar. */
const askYesterday = (sports: string[] = []) =>
  sports.length === 0 ? "" : ` ¿Hiciste ${[...new Set(sports)].join(" y ").toLocaleLowerCase("es-CL")} ayer? Márcalo en la app.`;

/** El aviso, o null si no hay nada que decir (descanso, o ya hiciste lo de hoy, y el plan no cambió). */
export function morningMessage(change: PlanChange, day: MorningDay): PushPayload | null {
  const { pending } = day;
  const base = { url: "/", tag: "morning" };
  const ask = askYesterday(day.unmarkedYesterday);
  const todayLine =
    pending.length > 0
      ? `Hoy: ${pending.map((s) => `${sessionText(s)} (${INTENSITY[s.intensity]})`).join(" + ")}.`
      : day.resolvedToday
        ? "Lo de hoy ya está registrado."
        : "Hoy toca descanso.";
  if (change === "new_week") return { ...base, title: "Tu semana está lista", body: `${todayLine} Mira la semana completa en la app.${ask}` };
  if (change === "changed") return { ...base, title: "Tu plan cambió", body: `${todayLine} Revisa en la app qué se movió y por qué.${ask}` };
  if (pending.length === 0) return null;
  const title = `Hoy: ${pending.map(sessionText).join(" + ")}`;
  const intensities = [...new Set(pending.map((s) => INTENSITY[s.intensity]))];
  const body = `Intensidad ${intensities.join(" y ")}. Cuando termines, ${pending.length > 1 ? "regístralas" : "regístrala"} en la app.${ask}`;
  return { ...base, title, body };
}
