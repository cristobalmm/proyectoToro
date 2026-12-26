// Textos de "Qué hacer" (ADR 0039). Solo formato: las partes, series y ejercicios los decide core (sessionGuide).
import { GYM_EXERCISES, type GuideExerciseId, type GuidePart, type GuideStep, type Intensity, type SessionGuide } from "@coach/core";
import { EXERCISE_HOW } from "./exercise-how";
import { musclesText } from "./muscle-text";
import { sourceLinks, type SourceLink } from "./sources";

export type GuideView = {
  parts: { title: string; time: string; lines: string[] }[];
  /** Por qué esos ejercicios y qué tener en cuenta. */
  notes: string[];
  /** Cómo se hace cada ejercicio (solo fuerza). `open`: se muestra sin tocar nada, para quien recién empieza. */
  how?: { open: boolean; items: { name: string; text: string }[] };
  sources: SourceLink[];
};

const EASY_START: Record<string, string> = {
  swimming: "Nada muy suave y sube el ritmo de a poco.",
  running: "Camina rápido o trota muy suave.",
  hiking: "Parte lento y sube el ritmo de a poco.",
  tennis: "Trota suave y muévete hacia los lados.",
  football: "Trota suave, hacia adelante y hacia los lados.",
  gym: "Camina, pedalea o muévete suave.",
  bodyweight: "Camina en el lugar y mueve brazos y piernas.",
};
const EASY_FINISH: Record<string, string> = {
  swimming: "Nada muy lento.",
  running: "Baja a un trote muy suave y termina caminando.",
  hiking: "Baja el ritmo antes de terminar.",
};
const DYNAMIC: Record<string, string> = {
  tennis: "Zancadas, giros de tronco, saltos cortos y saques de menos a más.",
  football: "Zancadas, equilibrio en un pie, saltos cortos y un par de aceleraciones.",
};
const EFFORT: Record<Intensity, string> = {
  easy: "suave: puedes conversar sin esfuerzo",
  moderate: "moderado: te cuesta un poco conversar",
  hard: "exigente: casi no puedes hablar",
};
const SWIM_EFFORT: Record<Intensity, string> = { easy: "suave", moderate: "a ritmo medio, parejo", hard: "rápido" };
const HOME_NAMES: Record<string, string> = { push_up: "Flexiones", step_up: "Subidas a un escalón firme", plank: "Plancha" };
const PER_LEG: GuideExerciseId[] = ["lunge", "step_up"];
const exerciseName = (id: GuideExerciseId) => HOME_NAMES[id] ?? GYM_EXERCISES.find((e) => e.id === id)?.name ?? id;
const nf = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
const times = (n: number) => (n === 1 ? "1 vez" : `${n} veces`);

function stepText(s: GuideStep, sportId: string, lastKg: Partial<Record<GuideExerciseId, number>>): string {
  switch (s.code) {
    case "easy_start":
      return EASY_START[sportId] ?? "Parte muy suave.";
    case "easy_finish":
      return EASY_FINISH[sportId] ?? "Camina suave hasta recuperar el aire.";
    case "dynamic_moves":
      return DYNAMIC[sportId] ?? "Movilidad y un par de aceleraciones.";
    case "light_sets":
      return sportId === "gym" ? "Haz una serie del primer ejercicio con poco peso." : "Haz unas repeticiones lentas del primer ejercicio.";
    case "continuous":
      return sportId === "swimming" ? `${s.minutes} min nadando ${SWIM_EFFORT[s.effort]}.` : `${s.minutes} min a ritmo ${EFFORT[s.effort]}.`;
    case "technique":
      return `${s.minutes} min de técnica: largos lentos cuidando un solo detalle, como la respiración o el agarre.`;
    case "swim_distance":
      return `${times(s.reps)} ${s.distanceM} m ${SWIM_EFFORT[s.effort]}, con ${s.restSec} s de pausa.`;
    case "swim_time":
      return `${times(s.reps)} ${s.workSec / 60} min ${SWIM_EFFORT[s.effort]}, con ${s.restSec} s de pausa.`;
    case "run_10_20_30":
      return `${s.blocks === 1 ? "1 bloque" : `${s.blocks} bloques`} de 5 min: repite 30 s suave, 20 s medio y 10 s rápido.${s.blocks > 1 ? " Descansa 2 min entre bloques." : ""}`;
    case "rally":
      return `${s.minutes} min de peloteo desde el fondo, buscando control.`;
    case "serves":
      return `${s.minutes} min de saques, de menos a más fuerza.`;
    case "points":
      return `${s.minutes} min jugando puntos.`;
    case "match":
      return `${s.minutes} min de partido. Dura lo que dura: no hace falta alargarlo.`;
    case "downhill_control":
      return "Baja con pasos cortos y controlados: la bajada es lo que más carga los cuádriceps.";
    case "exercise": {
      const kg = lastKg[s.exercise];
      return `${exerciseName(s.exercise)}: ${s.sets} series de ${s.reps[0]} a ${s.reps[1]} repeticiones${PER_LEG.includes(s.exercise) ? " por pierna" : ""}.${kg ? ` Último peso anotado: ${nf.format(kg)} kg.` : ""}`;
    }
    case "hold":
      return `${exerciseName(s.exercise)}: ${s.sets} series de ${s.seconds[0]} a ${s.seconds[1]} segundos.`;
  }
}

const TITLES: Record<GuidePart["kind"], string> = { warmup: "Calentamiento", main: "Parte principal", cooldown: "Vuelta a la calma" };

export function guideView(
  g: SessionGuide,
  sportId: string,
  opts: { lastKg?: Partial<Record<GuideExerciseId, number>>; /** No se pudieron leer tus ejercicios anteriores. */ historyFailed?: boolean; /** Recién empieza (ADR 0045). */ starting?: boolean } = {},
): GuideView {
  const strength = sportId === "gym" || sportId === "bodyweight";
  const notes: string[] = [];
  if (strength && opts.historyFailed) notes.push("No pudimos leer tus ejercicios anteriores, así que esta guía no los considera.");
  else if (g.focus.length > 0) notes.push(`Incluye ${musclesText(g.focus)}: no aparecen como foco en lo que registraste estos 7 días.`);
  if (g.avoided.length > 0) notes.push(`Dejamos fuera lo que más carga ${musclesText(g.avoided)}, porque ya tuvo trabajo ayer u hoy.`);
  if (strength) notes.push("Que cueste, pero no hace falta llegar al fallo. Si no puedes hacer alguno, cámbialo o sáltatelo.");
  if (strength && opts.starting) {
    notes.push(sportId === "gym" ? "Parte con poco peso: las últimas repeticiones tienen que costar, sin perder la forma. La primera vez, pide a alguien del gimnasio que te muestre las máquinas." : "Hazlos lento y para si algo te duele.");
  }
  if (sportId === "tennis") notes.push("Si tienes clase o partido, sigue ese formato: esto es solo una idea.");
  if (sportId === "swimming") notes.push("Si te falta el aire, alarga las pausas.");
  notes.push("El reparto de los minutos es un criterio práctico.");
  const items = g.parts.flatMap((p) =>
    p.steps.flatMap((s) => (s.code === "exercise" || s.code === "hold" ? [{ name: exerciseName(s.exercise), text: EXERCISE_HOW[s.exercise] }] : [])),
  );
  return {
    parts: g.parts.map((p) => ({
      title: TITLES[p.kind],
      time: p.outside ? `${p.minutes} min ${p.kind === "warmup" ? "antes de jugar" : "después de jugar"}` : `${p.minutes} min`,
      lines: p.steps.map((s) => stepText(s, sportId, opts.lastKg ?? {})),
    })),
    notes,
    ...(items.length > 0 ? { how: { open: opts.starting === true, items } } : {}),
    sources: sourceLinks(g.sources),
  };
}
