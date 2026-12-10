import {
  fillRatio,
  type SportIntensitySummary,
  type SportWeekComparison,
  type SwimPerformance,
  type WeekConsistency,
  type WeekEffort,
} from "@coach/core";
import { formatPace } from "./log-input";
import type { MetricSlide } from "./metric-slide-type";
import { themeInfo, type SportTheme } from "@/lib/sport-theme";

export type { MetricSlide };

export interface MetricsInput {
  /** Deporte que manda la visual (su dibujo) y la lámina de rendimiento. */
  theme: SportTheme;
  /** Nombre del deporte del tema, como en el catálogo ("Fútbol"). */
  sportName: string;
  consistency: WeekConsistency;
  streak: number;
  effort: WeekEffort;
  swim: SwimPerformance;
  swimMeters: SportWeekComparison;
  /** Minutos por intensidad del deporte del tema esta semana (lámina de rendimiento si no es natación). */
  minutes: SportIntensitySummary;
  minutesCmp: SportWeekComparison;
}

const n = (x: number) => x.toLocaleString("es-CL");
const weeks = (k: number) => (k === 1 ? "1 semana" : `${k} semanas`);
const SOURCE_MET = "Valores MET del 2024 Adult Compendium of Physical Activities (Herrmann et al., 2024).";

/**
 * Las tres láminas del carrusel (ADR 0016). Solo da formato: los números salen del motor (`@coach/core`).
 * Cada lámina dice qué la llena y su (i) explica qué es, cómo se calcula y sus límites.
 */
/** Lámina de constancia (también se recalcula en pantalla al registrar, sin esperar al servidor). */
export function consistencySlide(c: WeekConsistency, streak: number): MetricSlide {
  return {
    key: "consistency",
    name: "Constancia",
    ratio: fillRatio(c.activeDays, c.targetDays),
    value: `${c.activeDays} de ${c.targetDays}`,
    label: "días entrenados esta semana",
    mark: streak > 0 ? `Racha: ${weeks(streak)}` : "Meta: tus días por semana",
    description: `Constancia: entrenaste ${c.activeDays} de ${c.targetDays} días esta semana. Racha de ${weeks(streak)} cumpliendo la meta.`,
    info: {
      what: "Cuántos días distintos entrenaste esta semana, contra los días que te propusiste. Es lo que más cuesta sostener y lo que más pesa en el largo plazo.",
      how: [
        "Cuenta días distintos con al menos una sesión registrada, de lunes a hoy.",
        "Dos sesiones el mismo día cuentan como un día.",
        "La racha son las semanas seguidas cumpliendo la meta. La semana en curso suma si ya la cumpliste y no la corta si todavía no.",
      ],
      limits: ["La racha se calcula con tu meta actual: si la cambias en Ajustes, las semanas pasadas se miden con la nueva."],
    },
  };
}

export function metricSlides(m: MetricsInput): MetricSlide[] {
  const fills = themeInfo(m.theme).fills;
  const consistency = consistencySlide(m.consistency, m.streak);

  const e = m.effort;
  const effort: MetricSlide = {
    key: "effort",
    name: "Esfuerzo",
    ratio: fillRatio(e.points, e.avgPrev4),
    value: n(e.points),
    label: "puntos de esfuerzo",
    mark: e.avgPrev4 === null ? "Sin semanas previas para comparar" : `Tu promedio a esta altura: ${n(e.avgPrev4)}`,
    description:
      e.avgPrev4 === null
        ? `Esfuerzo: ${e.points} puntos esta semana. Aún no hay semanas previas para comparar.`
        : `Esfuerzo: ${e.points} puntos esta semana; tu promedio a esta altura de la semana es ${e.avgPrev4}.`,
    info: {
      what: "Cuánto esfuerzo sumaste, considerando la intensidad: una hora de partido intenso vale más que una hora de nado suave.",
      how: [
        "Cada sesión suma su MET × minutos. El MET mide cuántas veces el gasto de estar en reposo implica la actividad.",
        "Natación y trote con distancia: el MET sale de tu velocidad; trekking con distancia y desnivel, de la pendiente. Si no, sale de la intensidad 1–3 que anotaste.",
        `Se compara con tus ${e.weeksCounted > 0 ? weeks(e.weeksCounted) : "semanas"} anteriores cortadas en el mismo día que hoy, para que un miércoles no parezca "bajo el promedio" solo por ser miércoles.`,
        `${fills} al alcanzar tu promedio.`,
      ],
      limits: ["Es una estimación estandarizada, no una medición de tu cuerpo.", SOURCE_MET],
    },
  };

  let performance: MetricSlide;
  if (m.theme === "swimming") {
    const s = m.swim;
    const pace = s.recentSecPer100m === null ? "—" : formatPace(s.recentSecPer100m);
    const trend =
      s.trendSecPer100m === null
        ? null
        : s.trendSecPer100m < 0
          ? `${-s.trendSecPer100m} s más rápido que el mes anterior`
          : s.trendSecPer100m > 0
            ? `${s.trendSecPer100m} s más lento que el mes anterior`
            : "mismo ritmo que el mes anterior";
    performance = {
      key: "performance",
      name: "Rendimiento",
      ratio: fillRatio(m.swimMeters.current, m.swimMeters.avgPrev4),
      value: pace,
      label: s.recentSecPer100m === null ? "anota la distancia para ver tu ritmo" : "ritmo por 100 m",
      mark:
        m.swimMeters.avgPrev4 === null
          ? `${n(s.weekMeters)} m esta semana · sin semanas previas con distancia`
          : `${n(s.weekMeters)} m esta semana${trend ? ` · ${trend}` : ""}`,
      description:
        s.recentSecPer100m === null
          ? `Rendimiento en natación: ${s.weekMeters} metros esta semana. Sin ritmo todavía: anota la distancia al registrar.`
          : `Rendimiento en natación: ritmo de ${pace} por 100 metros en tus últimas ${s.recentCount} sesiones, ${s.weekMeters} metros esta semana${
              m.swimMeters.avgPrev4 === null ? "" : `; tu promedio a esta altura es ${m.swimMeters.avgPrev4}`
            }${trend ? `, ${trend}` : ""}.`,
      info: {
        what: "Tu ritmo nadando y cuánto nadas. Es la métrica que mejor muestra si estás mejorando.",
        how: [
          `Ritmo: tiempo total / distancia total de tus últimas ${s.recentCount || 3} sesiones con distancia (de los últimos 56 días). Una sesión larga pesa más que una corta.`,
          `Metros: esta semana ${n(s.weekMeters)} m; últimos 28 días ${n(s.monthMeters)} m.`,
          "La tendencia compara tus últimos 28 días con los 28 anteriores y aparece solo con al menos 3 sesiones en cada período.",
          m.swimMeters.avgPrev4 === null
            ? "Cuando tengas semanas anteriores con distancia, la piscina se llenará al alcanzar tus metros promedio a esta altura de la semana."
            : `La piscina se llena al alcanzar tus metros promedio a esta altura de la semana: ${n(m.swimMeters.avgPrev4)} m.`,
        ],
        limits: [
          "El ritmo promedio incluye las pausas en la pared: tu velocidad nadando es algo mayor.",
          "Si anotas algo más rápido que el récord mundial (unos 46 s por 100 m), se toma como error de ingreso y no se cuenta.",
        ],
      },
    };
  } else {
    // Cualquier otro deporte: minutos por intensidad (ADR 0019 §5; trote y trekking tendrán lámina propia).
    const sport = m.sportName.toLocaleLowerCase("es-CL");
    const mins = m.minutes.minutesByIntensity;
    performance = {
      key: "performance",
      name: "Rendimiento",
      ratio: fillRatio(m.minutesCmp.current, m.minutesCmp.avgPrev4),
      value: n(m.minutesCmp.current),
      label: `min de ${sport} esta semana`,
      mark: `Intensidad: ${mins.easy} / ${mins.moderate} / ${mins.hard} min (1/2/3)`,
      description: `Rendimiento en ${sport}: ${m.minutesCmp.current} minutos esta semana, ${mins.hard} de ellos a intensidad 3${
        m.minutesCmp.avgPrev4 === null ? "" : `; tu promedio a esta altura es ${m.minutesCmp.avgPrev4} min`
      }.`,
      info: {
        what: "Cuánto entrenaste y a qué intensidad.",
        how: [
          `Suma los minutos de ${sport} de lunes a hoy y los separa por la intensidad que anotaste (1 suave, 2 moderado, 3 intenso).`,
          m.minutesCmp.avgPrev4 === null
            ? "Cuando tengas semanas anteriores, el dibujo se completará al alcanzar tu promedio a esta altura de la semana."
            : `${fills} al alcanzar tu promedio a esta altura de la semana: ${n(m.minutesCmp.avgPrev4)} min.`,
        ],
        limits: ["La intensidad es la que anotas tú: es una percepción, no una medición."],
      },
    };
  }

  return [consistency, effort, performance];
}
