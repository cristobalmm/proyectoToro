// Tarjeta después de cada sesión (fase 3a-6, ADR 0004 y 0016), sin IA: cada dato sale de tus registros o de la
// investigación (docs/research/conocimiento-deportes.md). Puro: sin I/O.
import { addDays } from "./dates";
import { energyKcal, isValidLog, runSpeed, sessionMet, swimPace } from "./metrics";
import { routeComparison, type RouteFact } from "./routes";
import type { ISODate, Intensity, SessionLog, SportId } from "./types";

export interface PostSessionInput {
  session: { date: ISODate; sportId: SportId; durationMin: number; distanceM?: number; elevationGainM?: number; intensity?: Intensity; routeName?: string };
  /** Cualquier registro: solo cuentan los válidos de días ANTERIORES (nunca se compara consigo misma ni con el mismo día). */
  history: SessionLog[];
  /** Último peso (kg) o null. */
  weightKg: number | null;
  /** Tus trekkings con nombre (para comparar el mismo cerro); por defecto ninguno. */
  routeLogs?: SessionLog[];
}

export type PostSessionEnergy =
  | { kind: "estimate"; kcal: number; met: number; basis: "speed" | "grade" | "intensity" | "default" }
  /** El deporte tiene MET, pero falta un peso plausible. */
  | { kind: "needs_weight" }
  /** El deporte no tiene datos de energía. */
  | { kind: "unavailable" };

export type ProgressFact =
  | { kind: "first_of_sport" }
  /** deltaSec < 0: más rápido que tu ritmo reciente. */
  | { kind: "pace_vs_recent"; deltaSec: number; recentSecPer100m: number; sessions: number }
  | { kind: "longest_in_28d"; metric: "distance" | "duration"; value: number };

export interface SportWorked {
  groups: { label: string; muscles: string[] }[];
  caveat: string | null;
  sources: string[];
}

/** Qué trabaja cada deporte, según los estudios de la sección 2 de la investigación (F3–F9). */
export const SPORT_WORKED: Partial<Record<SportId, SportWorked>> = {
  swimming: {
    groups: [
      {
        label: "Tren superior",
        muscles: ["trapecio superior", "dorsal ancho", "pectoral mayor", "deltoides anterior y posterior", "tríceps", "bíceps"],
      },
      { label: "Piernas", muscles: ["recto femoral", "bíceps femoral", "gastrocnemio", "tibial anterior"] },
      { label: "Core (estabiliza, con poca activación)", muscles: ["recto abdominal", "oblicuos"] },
    ],
    caveat:
      "Son estudios del crol y se han concentrado en los brazos: falta medir mejor piernas y tronco. Describe el deporte, no mide tu sesión, y no trabaja todo el cuerpo por igual.",
    sources: ["F3", "F4", "F50", "F51"],
  },
  tennis: {
    groups: [
      { label: "Piernas (el saque nace aquí)", muscles: ["cuádriceps", "isquiotibiales", "rotadores de cadera"] },
      { label: "Tronco", muscles: ["oblicuos", "recto abdominal", "los que rotan la pelvis y el tronco (dan velocidad a la derecha)"] },
      { label: "Hombro", muscles: ["deltoides", "manguito rotador"] },
      { label: "Antebrazo", muscles: ["extensores de la muñeca"] },
    ],
    caveat: "Viene de estudios del saque y la derecha (en parte con jugadores de alto rendimiento): describe el deporte, no mide tu sesión.",
    sources: ["F6", "F7", "F8", "F9", "F52"],
  },
  // ADR 0019 (investigación §6.2).
  football: {
    groups: [
      {
        label: "Piernas (pierna que patea y de apoyo)",
        muscles: ["iliaco", "glúteo mayor", "glúteo medio", "vasto lateral y medial", "isquiotibiales", "gastrocnemio"],
      },
      { label: "Solo la pierna que patea", muscles: ["aductores de cadera", "tibial anterior"] },
    ],
    caveat: "Viene de estudios del pateo (empeine y borde interno), no de correr y cambiar de dirección en un partido: describe el deporte, no mide tu sesión.",
    sources: ["F34", "F35"],
  },
  hiking: {
    groups: [
      { label: "Al subir (más que en plano)", muscles: ["glúteo mayor", "vasto medial", "gemelos y sóleo"] },
      { label: "Al bajar", muscles: ["cuádriceps", "tibial anterior"] },
    ],
    caveat: "Viene de estudios de caminar con pendiente en trotadora, no en un cerro real: describe el deporte, no mide tu sesión.",
    sources: ["F36", "F37"],
  },
  running: {
    groups: [{ label: "Piernas (más mientras más rápido)", muscles: ["glúteo mayor", "vasto lateral", "bíceps femoral", "gastrocnemio", "tibial anterior"] }],
    caveat: "Viene de un estudio con corredores de medio fondo de élite: describe el deporte, no mide tu sesión.",
    sources: ["F38"],
  },
};

const RECENT_DAYS = 56;
const RECENT_MAX = 3;
const RECENT_MIN = 2;
const LONGEST_DAYS = 28;
const LONGEST_MIN_PRIOR = 3;

export interface PostSessionCard {
  sportId: SportId;
  durationMin: number;
  distanceM: number | null;
  /** Natación con distancia plausible (s/100 m, entero); si no, null. */
  paceSecPer100m: number | null;
  /** Trote con distancia plausible (s/km, entero); si no, null. */
  paceSecPerKm: number | null;
  /** Desnivel de subida (m), trekking; si no, null. */
  elevationGainM: number | null;
  energy: PostSessionEnergy;
  worked: SportWorked | null;
  /** Como máximo 2 datos, solo si los registros alcanzan para decirlos. */
  progress: ProgressFact[];
  /** Trekking con nombre: tu tiempo vs. tu mejor vez en el mismo cerro (aparte de progress). */
  route: RouteFact | null;
}

export function postSessionCard(input: PostSessionInput): PostSessionCard {
  const { session: s, weightKg } = input;
  const valid = isValidLog(s);
  const pace = s.sportId === "swimming" && s.distanceM !== undefined && valid ? swimPace(s.distanceM, s.durationMin) : null;

  const base = {
    sportId: s.sportId,
    durationMin: s.durationMin,
    distanceM: s.distanceM ?? null,
    paceSecPer100m: pace ? Math.round(pace.secPer100m) : null,
    paceSecPerKm: (() => {
      if (s.sportId !== "running" || s.distanceM === undefined || !valid) return null;
      const sp = runSpeed(s.distanceM, s.durationMin);
      return sp ? Math.round(sp.secPerKm) : null;
    })(),
    elevationGainM: s.sportId === "hiking" && s.elevationGainM !== undefined ? s.elevationGainM : null,
    worked: SPORT_WORKED[s.sportId] ?? null,
    route: routeComparison(s, input.routeLogs ?? []),
  };
  if (!valid) return { ...base, energy: { kind: "unavailable" }, progress: [] };

  // Energía (requiere tu peso): MET × 3,5 × kg / 200 × min, siempre "estimado".
  const met = sessionMet(s);
  let energy: PostSessionEnergy = { kind: "unavailable" };
  if (met) {
    const kcal = weightKg === null ? null : energyKcal(met.met, weightKg, s.durationMin);
    energy = kcal === null ? { kind: "needs_weight" } : { kind: "estimate", kcal, met: met.met, basis: met.basis };
  }

  // Solo registros válidos del mismo deporte de días anteriores.
  const before = input.history.filter((l) => l.sportId === s.sportId && isValidLog(l) && l.date < s.date);
  if (before.length === 0) return { ...base, energy, progress: [{ kind: "first_of_sport" }] };

  const progress: ProgressFact[] = [];
  const withPace = (from: ISODate) =>
    before
      .filter((l) => l.date >= from && l.distanceM !== undefined && swimPace(l.distanceM, l.durationMin) !== null)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  // Ritmo vs. tu ritmo reciente: tiempo total / distancia total de tus últimas (hasta 3) nadadas de 56 días.
  if (pace) {
    const recent = withPace(addDays(s.date, -RECENT_DAYS)).slice(0, RECENT_MAX);
    if (recent.length >= RECENT_MIN) {
      const time = recent.reduce((t, l) => t + l.durationMin, 0);
      const dist = recent.reduce((d, l) => d + l.distanceM!, 0);
      const recentSec = Math.round((time * 60 * 100) / dist);
      progress.push({
        kind: "pace_vs_recent",
        // Con los mismos valores redondeados que se muestran: "3:00 vs 3:06" siempre dice "6 s más rápido".
        deltaSec: Math.round(pace.secPer100m) - recentSec,
        recentSecPer100m: recentSec,
        sessions: recent.length,
      });
    }
  }

  // La más larga de los últimos 28 días: por distancia si nadaste con distancia; si no, por duración.
  const from28 = addDays(s.date, -LONGEST_DAYS);
  if (pace) {
    const prior = withPace(from28);
    if (prior.length >= LONGEST_MIN_PRIOR && prior.every((l) => s.distanceM! > l.distanceM!)) {
      progress.push({ kind: "longest_in_28d", metric: "distance", value: s.distanceM! });
    }
  } else {
    const prior = before.filter((l) => l.date >= from28);
    if (prior.length >= LONGEST_MIN_PRIOR && prior.every((l) => s.durationMin > l.durationMin)) {
      progress.push({ kind: "longest_in_28d", metric: "duration", value: s.durationMin });
    }
  }

  return { ...base, energy, progress: progress.slice(0, 2) };
}
