import { MAX_SESSION_MIN, MAX_SWIM_DISTANCE_M, MAX_SWIM_M_PER_MIN, swimBand, swimPace, type Intensity } from "@coach/core";

/** Intensidad 1–3 (como la pide el usuario) ↔ intensidad del motor. */
export const LEVELS: { value: Intensity; n: 1 | 2 | 3; label: string; help: Record<string, string> }[] = [
  { value: "easy", n: 1, label: "Suave", help: { tennis: "Peloteo o dobles tranquilos", default: "Cómodo, podrías conversar" } },
  { value: "moderate", n: 2, label: "Moderado", help: { tennis: "Juego normal, con algo de esfuerzo", default: "Te cuesta un poco conversar" } },
  { value: "hard", n: 3, label: "Intenso", help: { tennis: "Partido competitivo", default: "Casi no puedes hablar" } },
];

export type LogInput = { sportId: string; durationMin: number; distanceM: number | null; intensity: Intensity | null };
export type LogField = "duration" | "distance" | "intensity";
export type LogInputResult = { ok: true; value: LogInput } | { ok: false; errors: Partial<Record<LogField, string>> };

const isIntensity = (v: unknown): v is Intensity => v === "easy" || v === "moderate" || v === "hard";

/**
 * Valida lo que el usuario anota al registrar una sesión. Es igual o más estricta que `complete_session`
 * (que además verifica que la sesión sea del usuario) y usa los límites del motor (`@coach/core`).
 * Natación: distancia opcional; sin distancia, se pide intensidad. Otros deportes: intensidad, sin distancia.
 */
export function parseLogInput(raw: { sportId: string; duration: unknown; distance: unknown; intensity: unknown }): LogInputResult {
  const errors: Partial<Record<LogField, string>> = {};
  const swim = raw.sportId === "swimming";

  const duration = Number(raw.duration);
  if (!Number.isInteger(duration) || duration < 1 || duration > MAX_SESSION_MIN) {
    errors.duration = `Anota los minutos (entre 1 y ${MAX_SESSION_MIN}).`;
  }

  const distText = typeof raw.distance === "string" ? raw.distance.trim() : raw.distance;
  let distance: number | null = null;
  if (swim && distText !== "" && distText !== null && distText !== undefined) {
    distance = Number(distText);
    if (!Number.isInteger(distance) || distance < 1 || distance > MAX_SWIM_DISTANCE_M) {
      errors.distance = "Anota los metros como número entero, o déjalo vacío.";
    } else if (!errors.duration && distance / duration > MAX_SWIM_M_PER_MIN) {
      errors.distance = "Esa distancia no calza con el tiempo (sería más rápido que el récord mundial). Revisa ambos.";
    }
  }

  const intensity = isIntensity(raw.intensity) ? raw.intensity : null;
  if (!intensity && !(swim && distance !== null)) errors.intensity = "Elige qué tan intensa fue.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // En natación con distancia, la intensidad no se usa para el cálculo (manda la velocidad): no se guarda.
  return { ok: true, value: { sportId: raw.sportId, durationMin: duration, distanceM: distance, intensity: swim && distance !== null ? null : intensity } };
}

/** "2:40" para 160 s. */
export function formatPace(secPer100m: number): string {
  const s = Math.round(secPer100m);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Nombre de cada tramo de velocidad del motor (SWIM_SPEED_BANDS), en el mismo orden. */
const BAND_LABELS = ["ritmo tranquilo", "ritmo medio", "ritmo rápido", "ritmo muy rápido"];

/** Vista previa de natación mientras se escribe: ritmo y tramo (calculado en el motor), o null si no aplica. */
export function swimPreview(durationMin: number, distanceM: number): { pace: string; band: string } | null {
  const p = swimPace(distanceM, durationMin);
  const band = swimBand(distanceM, durationMin);
  if (!p || band === null) return null;
  return { pace: formatPace(p.secPer100m), band: BAND_LABELS[band]! };
}

/** Resumen de lo registrado: "40 min · 1.500 m · 2:40/100 m" o "60 min · intensidad 3". */
export function loggedSummary(l: { durationMin: number; distanceM?: number | null; intensity?: Intensity | null }): string {
  const parts = [`${l.durationMin} min`];
  if (l.distanceM) {
    parts.push(`${l.distanceM.toLocaleString("es-CL")} m`);
    const p = swimPace(l.distanceM, l.durationMin);
    if (p) parts.push(`${formatPace(p.secPer100m)}/100 m`);
  } else if (l.intensity) {
    parts.push(`intensidad ${LEVELS.find((x) => x.value === l.intensity)!.n}`);
  }
  return parts.join(" · ");
}
