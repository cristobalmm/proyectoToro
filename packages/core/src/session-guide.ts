// Qué hacer en la sesión (ADR 0039, investigación §8.5): calentamiento, parte principal y vuelta a la calma.
// Puro: devuelve códigos y números; la web pone el texto. Lo que cabe en tus minutos es un criterio práctico.
import { addDays } from "./dates";
import type { GymExerciseId } from "./gym";
import { EXERCISE_MUSCLES, MUSCLE_GROUPS, type MuscleGroup, type MuscleLoad } from "./muscles";
import type { ISODate, Intensity, SportId } from "./types";

export type HomeExerciseId = "push_up" | "step_up" | "plank";
export type GuideExerciseId = GymExerciseId | HomeExerciseId;

export type GuideStep =
  /** El mismo deporte, muy suave (calentar o terminar). */
  | { code: "easy_start" }
  | { code: "easy_finish" }
  /** Movilidad y aceleraciones antes de un partido. */
  | { code: "dynamic_moves" }
  /** Primeras repeticiones con poco peso. */
  | { code: "light_sets" }
  | { code: "continuous"; minutes: number; effort: Intensity }
  | { code: "technique"; minutes: number }
  /** Con tu ritmo conocido: series por distancia. */
  | { code: "swim_distance"; reps: number; distanceM: number; restSec: number; effort: Intensity }
  /** Sin ritmo conocido: series por tiempo. */
  | { code: "swim_time"; reps: number; workSec: number; restSec: number; effort: Intensity }
  /** 5 min alternando 30 s suave, 20 s medio y 10 s rápido, con 2 min de pausa (F72). */
  | { code: "run_10_20_30"; blocks: number }
  | { code: "rally"; minutes: number }
  | { code: "serves"; minutes: number }
  | { code: "points"; minutes: number }
  | { code: "match"; minutes: number }
  | { code: "downhill_control" }
  | { code: "exercise"; exercise: GuideExerciseId; sets: number; reps: [number, number] }
  | { code: "hold"; exercise: "plank"; sets: number; seconds: [number, number] };

export interface GuidePart {
  kind: "warmup" | "main" | "cooldown";
  minutes: number;
  /** Fuera de los minutos planificados: un partido dura lo que dura (tenis y fútbol). */
  outside: boolean;
  steps: GuideStep[];
}

export interface SessionGuide {
  parts: GuidePart[];
  /** Fuerza: grupos de los ejercicios elegidos que no trabajaste en los 7 días anteriores. */
  focus: MuscleGroup[];
  /** Fuerza: grupos cargados ese día o el anterior que hicieron descartar ejercicios. */
  avoided: MuscleGroup[];
  sources: string[];
}

export interface SessionGuideInput {
  sportId: SportId;
  date: ISODate;
  durationMin: number;
  intensity: Intensity;
  /** Ritmo reciente de nado (s/100 m), si se conoce. */
  swimSecPer100m?: number | null;
  /** Última vez que cada grupo fue principal en los 7 días anteriores (`muscleHistory`). */
  lastMain?: Partial<Record<MuscleGroup, ISODate>>;
  /** Ejercicios que ya anotaste alguna vez: habilita los que piden más técnica o fuerza. */
  knownExercises?: GymExerciseId[];
  /** Recién empieza (ADR 0045): menos ejercicios y series, y máquinas antes que barra. */
  starting?: boolean;
}

const MATCH_SPORTS: readonly SportId[] = ["tennis", "football"];
const HOME_MUSCLES: Record<HomeExerciseId, MuscleLoad> = {
  push_up: { main: ["chest", "arms"], support: [] },
  step_up: { main: ["glutes"], support: [] },
  plank: { main: ["core"], support: [] },
};
const loadOf = (id: GuideExerciseId): MuscleLoad => (id in HOME_MUSCLES ? HOME_MUSCLES[id as HomeExerciseId] : EXERCISE_MUSCLES[id as GymExerciseId]);
const HOME_LIST: GuideExerciseId[] = ["push_up", "lunge", "plank", "step_up", "crunch"];
/** Solo se proponen si ya los anotaste: piden más técnica o fuerza (criterio práctico). */
const NEEDS_EXPERIENCE: readonly GuideExerciseId[] = ["deadlift", "pull_up", "dip"];
/** Quien recién empieza (ADR 0045): tampoco los de barra, salvo que ya los haya anotado. */
const NOT_WHEN_STARTING: readonly GuideExerciseId[] = ["squat", "bench_press", "hip_thrust", "overhead_press"];
const MAX_EXERCISES = 6;
const STARTING_EXERCISES = 4;
const STARTING_SETS = 2;
const MIN_PER_SET = 2.5;
const REPS: [number, number] = [8, 12];
/** Bajo esto no hay espacio para partes: solo la principal, partiendo suave. */
const MIN_FOR_PARTS = 15;

/** Ejercicios que la guía puede proponer en ese deporte de fuerza. */
function exercisesFor(sportId: SportId, known: ReadonlySet<GuideExerciseId>, starting = false): GuideExerciseId[] {
  const gym = Object.keys(EXERCISE_MUSCLES) as GuideExerciseId[];
  // Sin press de banca, el pecho se trabaja con flexiones.
  const list = sportId === "gym" ? (starting ? [...gym, "push_up" as const] : gym) : sportId === "bodyweight" ? HOME_LIST : [];
  const excluded = starting ? [...NEEDS_EXPERIENCE, ...NOT_WHEN_STARTING] : NEEDS_EXPERIENCE;
  return list.filter((id) => !excluded.includes(id) || known.has(id));
}

/** Grupos que la guía de fuerza puede tomar como foco con tus deportes (no hay ejercicios para todos). */
export function guidableGroups(sportIds: SportId[]): MuscleGroup[] {
  const groups = new Set(sportIds.flatMap((sp) => exercisesFor(sp, new Set()).flatMap((id) => loadOf(id).main)));
  return MUSCLE_GROUPS.filter((g) => groups.has(g));
}

/** null si no hay guía para ese deporte o la duración no es válida. */
export function sessionGuide(input: SessionGuideInput): SessionGuide | null {
  const { sportId, durationMin: total, intensity } = input;
  if (!Number.isInteger(total) || total < 1) return null;
  const isMatch = MATCH_SPORTS.includes(sportId);
  const short = total < MIN_FOR_PARTS;
  const warm = isMatch ? 10 : short ? 0 : total >= 60 ? 10 : 5;
  const cool = isMatch ? 5 : short ? 0 : 5;
  const main = isMatch ? total : total - warm - cool;

  let steps: GuideStep[];
  let sources: string[];
  let focus: MuscleGroup[] = [];
  let avoided: MuscleGroup[] = [];
  switch (sportId) {
    case "swimming":
      steps = swimSteps(main, total, intensity, input.swimSecPer100m ?? null);
      sources = ["F68", "F71", "F73"];
      break;
    case "running":
      steps = runSteps(main, intensity);
      sources = intensity === "hard" ? ["F68", "F72"] : ["F68", "F73"];
      break;
    case "hiking":
      steps = [{ code: "continuous", minutes: main, effort: intensity }, { code: "downhill_control" }];
      sources = ["F56", "F73", "F74"];
      break;
    case "tennis":
      steps = tennisSteps(main, intensity);
      sources = ["F70"];
      break;
    case "football":
      steps = [{ code: "match", minutes: main }];
      sources = ["F69"];
      break;
    case "gym":
    case "bodyweight": {
      const s = strengthSteps(main, input);
      ({ steps, focus, avoided } = s);
      sources = ["F21", "F57", "F66"];
      break;
    }
    default:
      return null;
  }

  const strength = sportId === "gym" || sportId === "bodyweight";
  const parts: GuidePart[] = [{ kind: "main", minutes: main, outside: false, steps }];
  if (warm > 0)
    parts.unshift({
      kind: "warmup",
      minutes: warm,
      outside: isMatch,
      steps: isMatch ? [{ code: "easy_start" }, { code: "dynamic_moves" }] : strength ? [{ code: "easy_start" }, { code: "light_sets" }] : [{ code: "easy_start" }],
    });
  if (cool > 0) parts.push({ kind: "cooldown", minutes: cool, outside: isMatch, steps: [{ code: "easy_finish" }] });
  return { parts, focus, avoided, sources };
}

function swimSteps(main: number, total: number, intensity: Intensity, pace: number | null): GuideStep[] {
  const technique = main >= 20 ? 5 : 0;
  const rest = main - technique;
  // La serie principal ocupa como máximo 2/3 de la sesión (F71); la rápida, la mitad de lo que queda. Lo demás, suave.
  const setMin = Math.min(intensity === "hard" ? Math.floor(rest / 2) : rest, Math.floor((total * 2) / 3));
  const steps: GuideStep[] = [];
  if (technique) steps.push({ code: "technique", minutes: technique });
  const distanceM = intensity === "hard" ? 50 : 100;
  const restSec = intensity === "hard" ? 30 : 20;
  const known = pace !== null && Number.isFinite(pace) && pace > 0;
  const workSec = known ? (pace * distanceM) / 100 : intensity === "hard" ? 60 : 120;
  const reps = Math.floor((setMin * 60) / (workSec + restSec));
  // Muy corta para una serie: nadar parejo.
  if (reps < 2) return [...steps, { code: "continuous", minutes: rest, effort: intensity }];
  steps.push(
    known
      ? { code: "swim_distance", reps, distanceM, restSec, effort: intensity }
      : { code: "swim_time", reps, workSec, restSec, effort: intensity },
  );
  if (rest - setMin > 0) steps.push({ code: "continuous", minutes: rest - setMin, effort: "easy" });
  return steps;
}

function runSteps(main: number, intensity: Intensity): GuideStep[] {
  // Cada bloque: 5 min + 2 de pausa (la última pausa no hace falta).
  const blocks = intensity === "hard" ? Math.min(4, Math.floor((main + 2) / 7)) : 0;
  if (blocks === 0) return [{ code: "continuous", minutes: main, effort: intensity }];
  const left = main - (blocks * 7 - 2);
  return [{ code: "run_10_20_30", blocks }, ...(left > 0 ? [{ code: "continuous" as const, minutes: left, effort: "easy" as const }] : [])];
}

function tennisSteps(main: number, intensity: Intensity): GuideStep[] {
  if (intensity === "hard") return [{ code: "match", minutes: main }];
  const serves = main >= 30 ? 10 : 0;
  if (intensity === "easy") return [{ code: "rally", minutes: main - serves }, ...(serves ? [{ code: "serves" as const, minutes: serves }] : [])];
  const points = Math.floor(main / 2);
  return [
    ...(main - serves - points > 0 ? [{ code: "rally" as const, minutes: main - serves - points }] : []),
    ...(serves ? [{ code: "serves" as const, minutes: serves }] : []),
    ...(points > 0 ? [{ code: "points" as const, minutes: points }] : []),
  ];
}

/** Ejercicios de los grupos que menos trabajaste en 7 días, sin los que cargan lo de ayer (≥48 h para fuerza, F21). */
function strengthSteps(main: number, input: SessionGuideInput): { steps: GuideStep[]; focus: MuscleGroup[]; avoided: MuscleGroup[] } {
  const last = input.lastMain ?? {};
  const yesterday = addDays(input.date, -1);
  const tired = (g: MuscleGroup) => last[g] !== undefined && last[g]! >= yesterday;
  const known = new Set<GuideExerciseId>(input.knownExercises ?? []);
  const all = exercisesFor(input.sportId, known, input.starting);
  const fresh = all.filter((id) => !loadOf(id).main.some(tired));
  const pool = fresh.length > 0 ? fresh : all;
  const avoided = fresh.length > 0 ? MUSCLE_GROUPS.filter((g) => tired(g) && all.some((id) => !fresh.includes(id) && loadOf(id).main.includes(g))) : [];

  const sets = Math.min(input.starting ? STARTING_SETS : input.intensity === "easy" ? 2 : 3, Math.max(1, Math.floor(main / MIN_PER_SET)));
  const count = Math.min(pool.length, input.starting ? STARTING_EXERCISES : MAX_EXERCISES, Math.max(1, Math.floor(main / (sets * MIN_PER_SET))));
  const picked: GuideExerciseId[] = [];
  const covered = new Set<MuscleGroup>();
  while (picked.length < count) {
    const score = (id: GuideExerciseId) => {
      const l = loadOf(id);
      const m = l.main.filter((g) => !covered.has(g)).reduce((s, g) => s + (last[g] === undefined ? 3 : 1), 0);
      return m + l.support.filter((g) => !covered.has(g)).length * 0.25;
    };
    // Un grupo sin trabajar pesa más que dos ya trabajados. En empate gana el primero de la lista.
    const best = pool.filter((id) => !picked.includes(id)).reduce((a, b) => (score(b) > score(a) ? b : a));
    picked.push(best);
    loadOf(best).main.forEach((g) => covered.add(g));
  }
  return {
    steps: picked.map((id): GuideStep => (id === "plank" ? { code: "hold", exercise: "plank", sets, seconds: [20, 40] } : { code: "exercise", exercise: id, sets, reps: REPS })),
    focus: MUSCLE_GROUPS.filter((g) => covered.has(g) && last[g] === undefined),
    avoided,
  };
}
