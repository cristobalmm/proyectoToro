import {
  fillRatio,
  type HikePerformance,
  type RunPerformance,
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
  /** Trote: ritmo y km (lámina propia, ADR 0019 §5 paso 3b). */
  run: RunPerformance;
  runMeters: SportWeekComparison;
  /** Trekking: desnivel y km (lámina propia). */
  hike: HikePerformance;
  hikeElevation: SportWeekComparison;
  /**
   * Gimnasio (ADR 0019, paso 5b): volumen de la semana (kg) y cuántas sesiones tienen ejercicios con kg.
   * Sin volumen anotado nunca (ni esta semana ni antes), la lámina sigue en minutos.
   */
  gym?: { volume: SportWeekComparison; counts: { weekSessions: number; withVolume: number; bodyweightOnly: number; notLogged: number } };
}

const n = (x: number) => x.toLocaleString("es-CL");
/** 12400 → "12,4 km"; 5000 → "5 km". */
export const km = (meters: number) => `${(Math.round(meters / 100) / 10).toLocaleString("es-CL")} km`;
/** Diferencia de ritmo contra el mes anterior, en palabras (s por la unidad dada). */
const trendText = (sec: number | null, unit: string) =>
  sec === null
    ? null
    : sec < 0
      ? `${-sec} s/${unit} más rápido que el mes anterior`
      : sec > 0
        ? `${sec} s/${unit} más lento que el mes anterior`
        : "mismo ritmo que el mes anterior";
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
      what: "Cuánto esfuerzo sumaste, considerando la intensidad: una hora de partido exigente vale más que una hora de nado suave.",
      how: [
        "Cada sesión suma su MET × minutos. El MET mide cuántas veces el gasto de estar en reposo implica la actividad.",
        "Natación y trote con distancia: el MET sale de tu velocidad; trekking con distancia y desnivel, de la pendiente. Si no, sale de la intensidad que anotaste.",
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
          : `Rendimiento en natación: ritmo de ${pace} por 100 metros en ${s.recentCount === 1 ? "tu última sesión" : `tus últimas ${s.recentCount} sesiones`}, ${s.weekMeters} metros esta semana${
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
  } else if (m.theme === "running") {
    const r = m.run;
    const pace = r.recentSecPerKm === null ? "—" : formatPace(r.recentSecPerKm);
    const trend = trendText(r.trendSecPerKm, "km");
    const avg = m.runMeters.avgPrev4;
    performance = {
      key: "performance",
      name: "Rendimiento",
      ratio: fillRatio(m.runMeters.current, avg),
      value: pace,
      label: r.recentSecPerKm === null ? "anota la distancia para ver tu ritmo" : "ritmo por km",
      mark: avg === null ? `${km(r.weekMeters)} esta semana · sin semanas previas con distancia` : `${km(r.weekMeters)} esta semana${trend ? ` · ${trend}` : ""}`,
      description:
        r.recentSecPerKm === null
          ? `Rendimiento en trote: ${km(r.weekMeters)} esta semana. Sin ritmo todavía: anota la distancia al registrar.`
          : `Rendimiento en trote: ritmo de ${pace} por kilómetro en ${r.recentCount === 1 ? "tu última salida" : `tus últimas ${r.recentCount} salidas`}, ${km(r.weekMeters)} esta semana${
              avg === null ? "" : `; tu promedio a esta altura es ${km(avg)}`
            }${trend ? `, ${trend}` : ""}.`,
      info: {
        what: "Tu ritmo trotando y cuántos kilómetros haces. Es la métrica que mejor muestra si estás mejorando.",
        how: [
          `Ritmo: tiempo total / distancia total de tus últimas ${r.recentCount || 3} salidas con distancia (de los últimos 56 días). Una salida larga pesa más que una corta.`,
          `Kilómetros: esta semana ${km(r.weekMeters)}; últimos 28 días ${km(r.monthMeters)}.`,
          "La tendencia compara tus últimos 28 días con los 28 anteriores y aparece solo con al menos 3 salidas en cada período.",
          avg === null
            ? "Cuando tengas semanas anteriores con distancia, completarás la vuelta a la pista al alcanzar tus kilómetros promedio a esta altura de la semana."
            : `Completas la vuelta a la pista al alcanzar tus kilómetros promedio a esta altura de la semana: ${km(avg)}.`,
        ],
        limits: [
          "El ritmo promedio incluye las pausas (semáforos, tramos caminando): tu velocidad trotando es algo mayor.",
          "Si anotas algo más rápido que 25 km/h, se toma como error de ingreso y no se cuenta.",
        ],
      },
    };
  } else if (m.theme === "hiking") {
    const h = m.hike;
    const avg = m.hikeElevation.avgPrev4;
    const noneLogged = h.weekSessions > 0 && h.weekWithoutElevation === h.weekSessions;
    const missing = h.weekWithoutElevation === 0 ? "" : h.weekWithoutElevation === 1 ? " · 1 salida sin desnivel" : ` · ${h.weekWithoutElevation} salidas sin desnivel`;
    performance = {
      key: "performance",
      name: "Rendimiento",
      ratio: fillRatio(m.hikeElevation.current, avg),
      value: noneLogged ? "—" : n(h.weekElevationM),
      label: noneLogged ? "anota el desnivel para ver cuánto subiste" : "m de desnivel esta semana",
      mark: `${km(h.weekMeters)} esta semana${missing}${avg === null ? " · sin semanas previas con desnivel" : ""}`,
      description: noneLogged
        ? `Rendimiento en trekking: sin desnivel anotado; ${km(h.weekMeters)} esta semana.`
        : `Rendimiento en trekking: ${n(h.weekElevationM)} metros de desnivel y ${km(h.weekMeters)} esta semana${
            avg === null ? "" : `; tu promedio a esta altura es ${n(avg)} m`
          }${h.weekWithoutElevation > 0 ? `; ${h.weekWithoutElevation} de ${h.weekSessions} salidas sin desnivel anotado` : ""}.`,
      info: {
        what: "Cuánto subiste esta semana: en el cerro, el desnivel dice más que los kilómetros.",
        how: [
          `Suma el desnivel que anotaste de lunes a hoy: ${n(h.weekElevationM)} m (últimos 28 días: ${n(h.monthElevationM)} m).`,
          avg === null
            ? "Cuando tengas semanas anteriores con desnivel, llegarás a la cumbre al alcanzar tu desnivel promedio a esta altura de la semana."
            : `Llegas a la cumbre al alcanzar tu desnivel promedio a esta altura de la semana: ${n(avg)} m.`,
        ],
        limits: [
          "El desnivel es el que anotas (de tu reloj o una app): no lo medimos.",
          "Esta semana, las salidas sin desnivel anotado se cuentan aparte en vez de tomarlas como cero.",
          "En tu promedio de semanas anteriores sí cuentan como cero: anota el desnivel siempre para que la comparación sea justa.",
        ],
      },
    };
  } else if (m.theme === "gym" && m.gym && (m.gym.volume.current > 0 || m.gym.volume.avgPrev4 !== null || m.gym.counts.withVolume > 0)) {
    const g = m.gym;
    const c = g.counts;
    const cur = Math.round(g.volume.current);
    // Un promedio en 0 (hubo volumen hace más de 4 semanas y nada después) no sirve de referencia.
    const avg = g.volume.avgPrev4 === 0 ? null : g.volume.avgPrev4;
    const noVolume = c.weekSessions > 0 && c.withVolume === 0;
    const onlyBodyweight = noVolume && c.bodyweightOnly > 0 && c.notLogged === 0;
    const notes = [
      c.notLogged === 0 ? null : c.notLogged === 1 ? "1 sin ejercicios anotados" : `${c.notLogged} sin ejercicios anotados`,
      c.bodyweightOnly === 0 || onlyBodyweight ? null : c.bodyweightOnly === 1 ? "1 solo con peso corporal" : `${c.bodyweightOnly} solo con peso corporal`,
    ].filter(Boolean);
    performance = {
      key: "performance",
      name: "Rendimiento",
      ratio: fillRatio(cur, avg),
      value: noVolume ? "—" : n(cur),
      label: onlyBodyweight ? "esta semana, solo ejercicios con tu peso corporal" : noVolume ? "anota tus ejercicios para ver tu volumen" : "kg de volumen esta semana",
      mark: `${c.weekSessions === 1 ? "1 sesión" : `${c.weekSessions} sesiones`} esta semana${notes.length ? ` · ${notes.join(" · ")}` : ""}${
        avg === null ? " · sin semanas recientes con volumen" : ""
      }`,
      description: onlyBodyweight
        ? "Rendimiento en gimnasio: esta semana solo ejercicios con tu peso corporal, que no suman volumen."
        : noVolume
          ? "Rendimiento en gimnasio: sin ejercicios con kg anotados esta semana."
          : `Rendimiento en gimnasio: ${n(cur)} kg de volumen esta semana${avg === null ? "" : `; tu promedio a esta altura es ${n(avg)} kg`}${
              notes.length ? `; de ${c.weekSessions} sesiones, ${notes.join(" y ")}` : ""
            }.`,
      info: {
        what: "Cuánta carga moviste esta semana: series por repeticiones por kg de cada ejercicio, sumados.",
        how: [
          `Suma el volumen de tus ejercicios de lunes a hoy: ${n(cur)} kg.`,
          avg === null
            ? "Cuando tengas semanas recientes con volumen, la barra quedará cargada al alcanzar tu promedio a esta altura de la semana."
            : `${fills} al alcanzar tu promedio a esta altura de la semana: ${n(avg)} kg.`,
        ],
        limits: [
          "Es carga de entrenamiento, no fuerza: más volumen no significa que levantes más en una repetición.",
          "Los ejercicios con tu peso corporal (sin kg) no suman, para no inventar tu peso.",
          "En tu promedio, las sesiones sin ejercicios anotados cuentan como cero: anótalos siempre para que la comparación sea justa.",
        ],
      },
    };
  } else {
    // Cualquier otro deporte (y el gimnasio sin ejercicios anotados): minutos por intensidad.
    const sport = m.sportName.toLocaleLowerCase("es-CL");
    const mins = m.minutes.minutesByIntensity;
    performance = {
      key: "performance",
      name: "Rendimiento",
      ratio: fillRatio(m.minutesCmp.current, m.minutesCmp.avgPrev4),
      value: n(m.minutesCmp.current),
      label: `min de ${sport} esta semana`,
      mark: `Suave ${mins.easy} · moderada ${mins.moderate} · exigente ${mins.hard} min`,
      description: `Rendimiento en ${sport}: ${m.minutesCmp.current} minutos esta semana, ${mins.hard} de ellos a intensidad exigente${
        m.minutesCmp.avgPrev4 === null ? "" : `; tu promedio a esta altura es ${m.minutesCmp.avgPrev4} min`
      }.`,
      info: {
        what: "Cuánto entrenaste y a qué intensidad.",
        how: [
          `Suma los minutos de ${sport} de lunes a hoy y los separa por la intensidad que anotaste (suave, moderada o exigente). Sin intensidad anotada, cuentan como moderados.`,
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
