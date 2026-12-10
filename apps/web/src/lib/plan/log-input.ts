import {
  cleanRouteName,
  distancePlausible,
  elevationPlausible,
  MAX_ELEVATION_GAIN_M,
  MAX_ROUTE_NAME,
  MAX_RUN_KMH,
  MAX_SESSION_MIN,
  MAX_SWIM_DISTANCE_M,
  MAX_SWIM_M_PER_MIN,
  runSpeed,
  swimBand,
  swimPace,
  type Intensity,
} from "@coach/core";

/** Intensidad 1–3 (como la pide el usuario) ↔ intensidad del motor. */
export const LEVELS: { value: Intensity; n: 1 | 2 | 3; label: string; help: Record<string, string> }[] = [
  { value: "easy", n: 1, label: "Suave", help: { tennis: "Peloteo o dobles tranquilos", default: "Cómodo, podrías conversar" } },
  { value: "moderate", n: 2, label: "Moderado", help: { tennis: "Juego normal, con algo de esfuerzo", default: "Te cuesta un poco conversar" } },
  { value: "hard", n: 3, label: "Intenso", help: { tennis: "Partido competitivo", default: "Casi no puedes hablar" } },
];

export type LogInput = {
  sportId: string;
  durationMin: number;
  distanceM: number | null;
  elevationM: number | null;
  /** Nombre del cerro o ruta (solo trekking), ya limpio; null si no se anotó. */
  routeName: string | null;
  intensity: Intensity | null;
};
export type LogField = "duration" | "distance" | "elevation" | "route" | "intensity";

/** Qué campo de distancia pide cada deporte (ADR 0019): metros en natación, km en trote y trekking. */
export function distanceField(sportId: string): { unit: "m" | "km"; label: string; recommended: boolean } | null {
  if (sportId === "swimming") return { unit: "m", label: "Distancia (metros)", recommended: false };
  if (sportId === "running" || sportId === "hiking") return { unit: "km", label: "Distancia (km)", recommended: true };
  return null;
}

const MAX_KM = 100;
/** "5,2" o "5.2" → 5200 m. null si no es un número positivo de hasta 100 km. */
function kmToMeters(text: string): number | null {
  const km = Number(text.replace(",", "."));
  if (!Number.isFinite(km) || km <= 0 || km > MAX_KM) return null;
  const m = Math.round(km * 1000);
  return m >= 1 ? m : null;
}
const KMH_LIMIT: Record<string, number> = { running: MAX_RUN_KMH, hiking: 15 };
export type LogInputResult = { ok: true; value: LogInput } | { ok: false; errors: Partial<Record<LogField, string>> };

const isIntensity = (v: unknown): v is Intensity => v === "easy" || v === "moderate" || v === "hard";

/**
 * Valida lo que el usuario anota al registrar una sesión. Es igual o más estricta que `complete_session`
 * (que además verifica que la sesión sea del usuario) y usa los límites del motor (`@coach/core`).
 * Natación: distancia opcional; sin distancia, se pide intensidad. Otros deportes: intensidad, sin distancia.
 */
export function parseLogInput(raw: {
  sportId: string;
  duration: unknown;
  distance: unknown;
  /** Desnivel (m), solo trekking. */
  elevation?: unknown;
  /** Nombre del cerro o ruta, solo trekking (ADR 0020). */
  route?: unknown;
  intensity: unknown;
}): LogInputResult {
  const errors: Partial<Record<LogField, string>> = {};
  const swim = raw.sportId === "swimming";
  const field = distanceField(raw.sportId);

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
  } else if (field?.unit === "km" && typeof distText === "string" && distText !== "") {
    // Trote y trekking: km con coma o punto; se guarda en metros. Límites del motor (distancePlausible).
    distance = kmToMeters(distText);
    if (distance === null) {
      errors.distance = `Anota los km como número (por ejemplo 5,2), hasta ${MAX_KM}, o déjalo vacío.`;
    } else if (!errors.duration && !distancePlausible(raw.sportId, distance, duration)) {
      errors.distance = `Esa distancia no calza con el tiempo (sería más de ${KMH_LIMIT[raw.sportId]} km/h). Revisa ambos.`;
    }
  }

  // Desnivel (solo trekking): opcional, entero en metros, nunca mayor que la distancia.
  let elevation: number | null = null;
  const elevText = typeof raw.elevation === "string" ? raw.elevation.trim() : raw.elevation;
  if (raw.sportId === "hiking" && elevText !== "" && elevText !== null && elevText !== undefined) {
    elevation = Number(elevText);
    if (!Number.isInteger(elevation) || !elevationPlausible(elevation, errors.distance ? null : distance)) {
      errors.elevation =
        Number.isInteger(elevation) && elevation >= 0 && elevation <= MAX_ELEVATION_GAIN_M
          ? "El desnivel no puede ser mayor que la distancia. Revisa ambos."
          : `Anota los metros de subida como número entero (0 a ${MAX_ELEVATION_GAIN_M}), o déjalo vacío.`;
    }
  }

  // Nombre del cerro (solo trekking): opcional; en otros deportes se ignora.
  let routeName: string | null = null;
  if (raw.sportId === "hiking" && typeof raw.route === "string" && raw.route.trim() !== "") {
    routeName = cleanRouteName(raw.route);
    if (routeName === null) errors.route = `El nombre puede tener hasta ${MAX_ROUTE_NAME} caracteres.`;
  }

  const intensity = isIntensity(raw.intensity) ? raw.intensity : null;
  if (!intensity && !(swim && distance !== null)) errors.intensity = "Elige qué tan intensa fue.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // En natación con distancia, la intensidad no se usa para el cálculo (manda la velocidad): no se guarda.
  return {
    ok: true,
    value: { sportId: raw.sportId, durationMin: duration, distanceM: distance, elevationM: elevation, routeName, intensity: swim && distance !== null ? null : intensity },
  };
}

/** "2:40" para 160 s. */
/** Ritmo en segundos (por 100 m o por km) como "m:ss"; desde una hora, "h:mm:ss". */
export function formatPace(seconds: number): string {
  const s = Math.round(seconds);
  const ss = String(s % 60).padStart(2, "0");
  if (s >= 3600) return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${ss}`;
  return `${Math.floor(s / 60)}:${ss}`;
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

const km = (m: number) => `${(m / 1000).toLocaleString("es-CL", { maximumFractionDigits: 2 })} km`;

/**
 * Resumen de lo registrado: "40 min · 1.500 m · 2:40/100 m", "30 min · 5 km · 6:00/km",
 * "180 min · 10,5 km · 600 m de desnivel" o "60 min · intensidad 3". Sin deporte, una distancia es de natación.
 */
export function loggedSummary(l: {
  sportId?: string;
  durationMin: number;
  distanceM?: number | null;
  elevationM?: number | null;
  intensity?: Intensity | null;
}): string {
  const parts = [`${l.durationMin} min`];
  if (l.distanceM && (l.sportId === "running" || l.sportId === "hiking")) {
    parts.push(km(l.distanceM));
    if (l.sportId === "running") {
      const sp = runSpeed(l.distanceM, l.durationMin);
      if (sp) parts.push(`${formatPace(sp.secPerKm)}/km`);
    }
    if (l.elevationM !== null && l.elevationM !== undefined) parts.push(`${l.elevationM.toLocaleString("es-CL")} m de desnivel`);
  } else if (l.distanceM) {
    parts.push(`${l.distanceM.toLocaleString("es-CL")} m`);
    const p = swimPace(l.distanceM, l.durationMin);
    if (p) parts.push(`${formatPace(p.secPer100m)}/100 m`);
  } else if (l.intensity) {
    parts.push(`intensidad ${LEVELS.find((x) => x.value === l.intensity)!.n}`);
  }
  return parts.join(" · ");
}

/**
 * Qué deporte se registra: el de la sesión si no se eligió nada; el plan B solo si la sesión lo tiene.
 * null = se eligió un deporte que no corresponde (formulario viejo o manipulado).
 */
export function doneSportOf(sportId: string, altSportId: string | null, raw: FormDataEntryValue | null): string | null {
  if (raw === null || raw === "" || raw === sportId) return sportId;
  return altSportId !== null && raw === altSportId ? altSportId : null;
}
