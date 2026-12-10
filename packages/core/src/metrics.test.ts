import { describe, expect, it } from "vitest";
import {
  consistencyBase,
  liveConsistency,
  consistencyOutlook,
  swimBand,
  MET_TABLE,
  SWIM_SPEED_BANDS,
  consistencyStreak,
  effortPoints,
  fillRatio,
  energyKcal,
  sessionMet,
  sportIntensitySummary,
  sportWeekComparison,
  swimPace,
  swimPerformance,
  tennisSummary,
  weekConsistency,
  weekEffort,
} from "./metrics";
import { addDays } from "./dates";
import type { Intensity, SessionLog } from "./types";

// Semana de referencia: lunes 2026-12-07; "hoy" es el miércoles 2026-12-09.
const MON = "2026-12-07";
const TODAY = "2026-12-09";

const log = (date: string, sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "tap",
  ...extra,
});
const swim = (date: string, distanceM: number | undefined, durationMin: number, intensity?: Intensity): SessionLog =>
  log(date, "swimming", durationMin, { distanceM, intensity });
const tennis = (date: string, durationMin: number, intensity?: Intensity): SessionLog =>
  log(date, "tennis", durationMin, { intensity });

/** `days` sesiones en días distintos de la semana que parte en `weekStart`. */
const activeWeek = (weekStart: string, days: number): SessionLog[] =>
  Array.from({ length: days }, (_, i) => swim(addDays(weekStart, i), undefined, 30));

describe("valores MET contra docs/research/conocimiento-deportes.md", () => {
  // Copia literal de la tabla "MET por deporte e intensidad de la app" y de la Decisión 2 del documento.
  // Si cambias un número aquí o en metrics.ts, cambia primero la fuente (Compendium 2024) en el documento.
  it("MET_TABLE coincide con la tabla del documento (valor y código del Compendium)", () => {
    expect(MET_TABLE).toEqual({
      swimming: {
        easy: { met: 5.8, code: "18240" },
        moderate: { met: 8.0, code: "18290" },
        hard: { met: 9.8, code: "18230" },
      },
      tennis: {
        easy: { met: 4.5, code: "15685" },
        moderate: { met: 6.8, code: "15675" },
        hard: { met: 8.0, code: "15676" },
      },
      running: {
        easy: { met: 6.0, code: "12010" },
        moderate: { met: 7.5, code: "12020" },
        hard: { met: 9.3, code: "12050" },
      },
      bodyweight: {
        easy: { met: 2.8, code: "02024" },
        moderate: { met: 3.8, code: "02022" },
        hard: { met: 7.5, code: "02020" },
      },
      // Investigación §6.1 (ADR 0019).
      football: {
        easy: { met: 7.0, code: "15610" },
        moderate: { met: 7.0, code: "15610" },
        hard: { met: 9.5, code: "15605" },
      },
      hiking: {
        easy: { met: 3.8, code: "17081" },
        moderate: { met: 5.3, code: "17082" },
        hard: { met: 6.0, code: "17080" },
      },
      gym: {
        easy: { met: 3.5, code: "02054" },
        moderate: { met: 5.0, code: "02052" },
        hard: { met: 6.0, code: "02050" },
      },
    });
  });

  it("SWIM_SPEED_BANDS coincide con los tramos de crol del documento (MET y código), en orden creciente", () => {
    expect(SWIM_SPEED_BANDS.map(({ met, code }) => ({ met, code }))).toEqual([
      { met: 5.8, code: "18292" },
      { met: 8.0, code: "18290" },
      { met: 10.5, code: "18280" },
      { met: 14.5, code: "18294" },
    ]);
    const limits = SWIM_SPEED_BANDS.map((b) => b.maxMPerMin);
    expect(limits).toEqual([...limits].sort((a, b) => a - b));
    expect(limits[limits.length - 1]).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("swimPace", () => {
  it("calcula metros por minuto y segundos por 100 m (1500 m en 40 min → 37,5 m/min y 160 s/100 m)", () => {
    const pace = swimPace(1500, 40);
    expect(pace).not.toBeNull();
    expect(pace!.mPerMin).toBeCloseTo(37.5, 10);
    expect(pace!.secPer100m).toBeCloseTo(160, 10);
  });

  it("calcula otro ritmo correctamente (1000 m en 20 min → 50 m/min y 120 s/100 m)", () => {
    const pace = swimPace(1000, 20);
    expect(pace!.mPerMin).toBeCloseTo(50, 10);
    expect(pace!.secPer100m).toBeCloseTo(120, 10);
  });

  it.each([
    ["distancia 0", 0, 40],
    ["distancia negativa", -100, 40],
    ["duración 0", 1500, 0],
    ["duración negativa", 1500, -5],
    ["distancia NaN", Number.NaN, 40],
    ["duración NaN", 1500, Number.NaN],
    ["distancia infinita", Number.POSITIVE_INFINITY, 40],
    ["duración infinita", 1500, Number.POSITIVE_INFINITY],
  ])("devuelve null con %s", (_label, distanceM, durationMin) => {
    expect(swimPace(distanceM, durationMin)).toBeNull();
  });
});

describe("sessionMet", () => {
  describe("natación con distancia: manda la velocidad", () => {
    it("1500 m en 40 min (37,5 m/min) → 5,8 MET, código 18292, basis speed", () => {
      expect(sessionMet(swim(MON, 1500, 40))).toEqual({ met: 5.8, code: "18292", basis: "speed" });
    });

    it("exactamente 41,15 m/min cae en el primer tramo", () => {
      expect(sessionMet(swim(MON, 411.5, 10))).toEqual({ met: 5.8, code: "18292", basis: "speed" });
    });

    it("apenas sobre 41,15 m/min cae en el segundo tramo", () => {
      expect(sessionMet(swim(MON, 412, 10))).toEqual({ met: 8.0, code: "18290", basis: "speed" });
    });

    it("exactamente 57,15 m/min sigue en el segundo tramo y sobre eso pasa al tercero", () => {
      expect(sessionMet(swim(MON, 571.5, 10))).toEqual({ met: 8.0, code: "18290", basis: "speed" });
      expect(sessionMet(swim(MON, 572, 10))).toEqual({ met: 10.5, code: "18280", basis: "speed" });
    });

    it("exactamente 82,3 m/min cae en el tercer tramo", () => {
      expect(sessionMet(swim(MON, 823, 10))).toEqual({ met: 10.5, code: "18280", basis: "speed" });
    });

    it("sobre 82,3 m/min cae en el cuarto tramo (élite)", () => {
      expect(sessionMet(swim(MON, 830, 10))).toEqual({ met: 14.5, code: "18294", basis: "speed" });
    });

    it("ignora la intensidad registrada si hay distancia válida", () => {
      expect(sessionMet(swim(MON, 1500, 40, "hard"))).toEqual({ met: 5.8, code: "18292", basis: "speed" });
      expect(sessionMet(swim(MON, 830, 10, "easy"))).toEqual({ met: 14.5, code: "18294", basis: "speed" });
    });
  });

  describe("natación sin distancia: manda la intensidad", () => {
    it.each([
      ["easy", 5.8, "18240"],
      ["moderate", 8.0, "18290"],
      ["hard", 9.8, "18230"],
    ] as const)("intensidad %s → %s MET (código %s), basis intensity", (intensity, met, code) => {
      expect(sessionMet(swim(MON, undefined, 45, intensity))).toEqual({ met, code, basis: "intensity" });
    });

    it("sin intensidad usa moderado con basis default", () => {
      expect(sessionMet(swim(MON, undefined, 45))).toEqual({ met: 8.0, code: "18290", basis: "default" });
    });

    it("una distancia 0 no es válida: usa la intensidad registrada", () => {
      expect(sessionMet(swim(MON, 0, 45, "hard"))).toEqual({ met: 9.8, code: "18230", basis: "intensity" });
    });
  });

  describe("otros deportes: tabla según intensidad", () => {
    it("tenis con intensidad usa la tabla (suave → 4,5, código 15685)", () => {
      expect(sessionMet(tennis(MON, 60, "easy"))).toEqual({ met: 4.5, code: "15685", basis: "intensity" });
      expect(sessionMet(tennis(MON, 60, "hard"))).toEqual({ met: 8.0, code: "15676", basis: "intensity" });
    });

    it("tenis sin intensidad usa moderado con basis default", () => {
      expect(sessionMet(tennis(MON, 60))).toEqual({ met: 6.8, code: "15675", basis: "default" });
    });

    it("tenis ignora la distancia aunque venga", () => {
      expect(sessionMet(log(MON, "tennis", 60, { distanceM: 3000, intensity: "easy" }))).toEqual({
        met: 4.5,
        code: "15685",
        basis: "intensity",
      });
    });

    it("trote usa la tabla según intensidad, y moderado por defecto", () => {
      expect(sessionMet(log(MON, "running", 30, { intensity: "hard" }))).toEqual({ met: 9.3, code: "12050", basis: "intensity" });
      expect(sessionMet(log(MON, "running", 30))).toEqual({ met: 7.5, code: "12020", basis: "default" });
    });

    it("peso corporal usa la tabla según intensidad, y moderado por defecto", () => {
      expect(sessionMet(log(MON, "bodyweight", 20, { intensity: "easy" }))).toEqual({ met: 2.8, code: "02024", basis: "intensity" });
      expect(sessionMet(log(MON, "bodyweight", 20))).toEqual({ met: 3.8, code: "02022", basis: "default" });
    });

    it("un deporte desconocido devuelve null", () => {
      expect(sessionMet(log(MON, "yoga", 30, { intensity: "easy" }))).toBeNull();
    });
  });
});

describe("energyKcal", () => {
  it("aplica MET × 3,5 × kg / 200 × min (8,0 MET, 70 kg, 45 min → 441 kcal)", () => {
    expect(energyKcal(8.0, 70, 45)).toBe(441);
  });

  it("redondea al entero (5,8 MET, 60 kg, 30 min = 182,7 → 183)", () => {
    expect(energyKcal(5.8, 60, 30)).toBe(183);
  });

  it("acepta los pesos límite 25 kg y 300 kg", () => {
    expect(energyKcal(8.0, 25, 10)).toBe(35);
    expect(energyKcal(8.0, 300, 10)).toBe(420);
  });

  it.each([
    ["peso bajo 25 kg", 8.0, 24.9, 45],
    ["peso sobre 300 kg", 8.0, 300.1, 45],
    ["peso NaN", 8.0, Number.NaN, 45],
    ["duración 0", 8.0, 70, 0],
    ["duración negativa", 8.0, 70, -10],
    ["MET 0", 0, 70, 45],
    ["MET negativo", -1, 70, 45],
  ])("devuelve null con %s", (_label, met, kg, min) => {
    expect(energyKcal(met, kg, min)).toBeNull();
  });
});

describe("effortPoints", () => {
  it("una lista vacía da 0 puntos", () => {
    expect(effortPoints([])).toBe(0);
  });

  it("suma MET × minutos de cada sesión usando sessionMet", () => {
    // natación 1500 m/40 min → 5,8 × 40 = 232; tenis sin intensidad → 6,8 × 60 = 408
    expect(effortPoints([swim(MON, 1500, 40), tennis(MON, 60)])).toBe(640);
  });

  it("los deportes desconocidos aportan 0", () => {
    expect(effortPoints([log(MON, "yoga", 60), log(MON, "running", 25, { intensity: "easy" })])).toBe(150);
  });

  it("redondea cada sesión por separado antes de sumar", () => {
    // 3,8 × 17 = 64,6 → 65 por sesión → 130 (redondear la suma daría 129)
    const s = log(MON, "bodyweight", 17, { intensity: "moderate" });
    expect(effortPoints([s, { ...s }])).toBe(130);
  });
});

describe("weekEffort", () => {
  // Hoy es miércoles: las semanas anteriores se comparan de lunes a miércoles.
  it("suma los puntos de la semana hasta hoy inclusive, ignorando futuros y otras semanas", () => {
    const logs = [
      tennis(MON, 60), // 408
      log(TODAY, "running", 25, { intensity: "easy" }), // 150 (hoy cuenta)
      tennis("2026-12-10", 60, "hard"), // futuro
      tennis("2026-12-06", 60, "easy"), // semana anterior
    ];
    expect(weekEffort(logs, MON, TODAY).points).toBe(558);
  });

  it("compara contra las 4 semanas anteriores HASTA EL MISMO DÍA, contando semanas en 0 desde la primera actividad", () => {
    const logs = [
      tennis(MON, 60),
      tennis("2026-12-01", 60, "easy"), // semana 11-30, martes: 270
      tennis("2026-12-06", 60, "easy"), // semana 11-30, domingo: después del miércoles, no entra
      // semana 11-23: sin registros → cuenta como 0 (ya había actividad antes)
      log("2026-11-16", "running", 40, { intensity: "moderate" }), // semana 11-16, lunes: 300
      tennis("2026-11-10", 60), // semana 11-09, martes: 408 (primera actividad)
    ];
    expect(weekEffort(logs, MON, TODAY)).toEqual({ points: 408, avgPrev4: 245, weeksCounted: 4 }); // (270+0+300+408)/4 = 244,5
  });

  it("un usuario nuevo solo se compara con las semanas desde su primera actividad", () => {
    const logs = [tennis(MON, 60), tennis("2026-12-01", 60, "easy")];
    expect(weekEffort(logs, MON, TODAY)).toEqual({ points: 408, avgPrev4: 270, weeksCounted: 1 });
  });

  it("sin actividad previa el promedio es null", () => {
    expect(weekEffort([tennis(MON, 60)], MON, TODAY)).toEqual({ points: 408, avgPrev4: null, weeksCounted: 0 });
    expect(weekEffort([], MON, TODAY)).toEqual({ points: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("duraciones inválidas no suman ni cuentan como primera actividad", () => {
    const logs = [tennis(MON, 60), tennis("2026-11-10", Number.NaN), tennis("2026-11-11", -30), tennis("2026-11-12", 0)];
    expect(weekEffort(logs, MON, TODAY)).toEqual({ points: 408, avgPrev4: null, weeksCounted: 0 });
  });
});

describe("weekConsistency", () => {
  it("cuenta días distintos con registros hasta hoy; dos sesiones el mismo día cuentan 1", () => {
    const logs = [
      swim(MON, 1000, 30),
      tennis(MON, 60),
      log("2026-12-08", "running", 30),
      tennis("2026-12-10", 60), // futuro
      tennis("2026-12-06", 60), // semana anterior
    ];
    expect(weekConsistency(logs, MON, TODAY, 3)).toEqual({ activeDays: 2, targetDays: 3, met: false });
  });

  it("cumple cuando los días activos igualan la meta (hoy incluido)", () => {
    const logs = [swim(MON, 1000, 30), log("2026-12-08", "running", 30), tennis(TODAY, 60)];
    expect(weekConsistency(logs, MON, TODAY, 3)).toEqual({ activeDays: 3, targetDays: 3, met: true });
  });

  it("cumple cuando los días activos superan la meta", () => {
    const logs = activeWeek(MON, 3);
    expect(weekConsistency(logs, MON, TODAY, 2)).toEqual({ activeDays: 3, targetDays: 2, met: true });
  });

  it("una semana vacía tiene 0 días activos", () => {
    expect(weekConsistency([], MON, TODAY, 3)).toEqual({ activeDays: 0, targetDays: 3, met: false });
  });
});

describe("consistencyStreak", () => {
  const W = (n: number) => addDays(MON, -7 * n); // lunes de n semanas atrás

  it("sin registros la racha es 0", () => {
    expect(consistencyStreak([], TODAY, 2)).toBe(0);
  });

  it("3 semanas cumplidas y la actual incompleta → 3 (la actual no rompe la racha)", () => {
    const logs = [...activeWeek(W(1), 2), ...activeWeek(W(2), 2), ...activeWeek(W(3), 2), ...activeWeek(W(4), 1), ...activeWeek(MON, 1)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(3);
  });

  it("3 semanas cumplidas y la actual ya cumplida → 4", () => {
    const logs = [...activeWeek(W(1), 2), ...activeWeek(W(2), 2), ...activeWeek(W(3), 2), ...activeWeek(MON, 2)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(4);
  });

  it("una semana fallida en medio corta la racha", () => {
    const logs = [...activeWeek(W(1), 2), ...activeWeek(W(2), 1), ...activeWeek(W(3), 2), ...activeWeek(W(4), 2)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(1);
  });

  it("si la semana anterior falló y la actual no está cumplida, la racha es 0", () => {
    const logs = [...activeWeek(W(2), 2), ...activeWeek(W(3), 2), ...activeWeek(MON, 1)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(0);
  });

  it("si la semana anterior falló pero la actual ya cumplió, la racha es 1", () => {
    const logs = [...activeWeek(W(2), 2), ...activeWeek(MON, 2)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(1);
  });

  it("solo cuenta los días de la semana actual hasta hoy", () => {
    // 1 día hasta hoy + 1 día futuro: la actual no está cumplida, la racha previa se mantiene
    const logs = [...activeWeek(W(1), 2), swim(MON, undefined, 30), swim("2026-12-11", undefined, 30)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(1);
  });

  it("dos sesiones el mismo día no cumplen una meta de 2 días", () => {
    const logs = [swim(W(1), undefined, 30), tennis(W(1), 60)];
    expect(consistencyStreak(logs, TODAY, 2)).toBe(0);
  });

  it("respeta el tope maxWeeks", () => {
    const logs = Array.from({ length: 10 }, (_, i) => activeWeek(W(i + 1), 2)).flat();
    expect(consistencyStreak(logs, TODAY, 2, 4)).toBe(4);
    expect(consistencyStreak([...logs, ...activeWeek(MON, 2)], TODAY, 2, 4)).toBe(4);
  });
});

describe("swimPerformance", () => {
  it("metros de la semana y de los últimos 28 días; solo natación con distancia válida", () => {
    const logs = [
      swim(MON, 1500, 40),
      swim(TODAY, 2000, 50),
      swim("2026-12-10", 1000, 25), // futuro
      swim("2026-11-12", 1000, 30), // hace 27 días: entra a los 28
      swim("2026-11-11", 1000, 30), // hace 28 días: no entra
      swim("2026-12-08", undefined, 45), // sin distancia
      tennis("2026-12-08", 60),
    ];
    const r = swimPerformance(logs, MON, TODAY);
    expect(r.weekMeters).toBe(3500);
    expect(r.monthMeters).toBe(4500);
  });

  it("ritmo reciente = tiempo total / distancia total de las últimas 3 sesiones (una larga pesa más)", () => {
    const logs = [swim("2026-12-01", 200, 4), swim("2026-12-03", 3000, 60), swim(MON, 1000, 20), swim("2026-11-20", 100, 5)];
    // últimas 3: 84 min / 4200 m → 120 s/100 m (un promedio simple daría 120 también; con la de 100 m en 5 min no entra)
    const r = swimPerformance(logs, MON, TODAY);
    expect(r).toMatchObject({ recentSecPer100m: 120, recentCount: 3 });
  });

  it("el ritmo reciente solo usa los últimos 56 días y dice cuántas sesiones usó", () => {
    const old = swim("2026-09-01", 1000, 20);
    expect(swimPerformance([old], MON, TODAY)).toMatchObject({ recentSecPer100m: null, recentCount: 0, bestSecPer100m: null });
    expect(swimPerformance([old, swim(MON, 1000, 25)], MON, TODAY)).toMatchObject({ recentSecPer100m: 150, recentCount: 1 });
  });

  it("mejor ritmo de las últimas 8 semanas", () => {
    const logs = [swim(MON, 1000, 25), swim("2026-11-20", 1000, 22), swim("2026-10-01", 1000, 15)];
    expect(swimPerformance(logs, MON, TODAY).bestSecPer100m).toBe(132);
  });

  it("tendencia: exige al menos 3 sesiones en cada período de 28 días", () => {
    const recent = [swim("2026-11-20", 1000, 25), swim("2026-11-27", 1000, 25), swim(MON, 1000, 25)]; // 150
    const before = [swim("2026-10-20", 1000, 27), swim("2026-10-27", 1000, 27), swim("2026-11-03", 1000, 27)]; // 162
    expect(swimPerformance([...recent, ...before], MON, TODAY).trendSecPer100m).toBe(-12); // más rápido
    expect(swimPerformance([...recent, ...before.slice(1)], MON, TODAY).trendSecPer100m).toBeNull();
  });

  it("distancias absurdas (más rápido que el récord mundial) no cuentan para ritmos ni metros", () => {
    const r = swimPerformance([swim(MON, 10000, 5)], MON, TODAY);
    expect(r).toMatchObject({ weekMeters: 0, monthMeters: 0, recentSecPer100m: null, bestSecPer100m: null });
  });

  it("una lista vacía da metros en 0 y ritmos null", () => {
    expect(swimPerformance([], MON, TODAY)).toEqual({
      weekMeters: 0, monthMeters: 0, recentSecPer100m: null, recentCount: 0, bestSecPer100m: null, trendSecPer100m: null,
    });
  });
});

describe("guardas contra datos inválidos (revisión)", () => {
  it("una duración NaN, 0 o negativa no daña los puntos, los días activos ni el tenis", () => {
    const bad = [tennis(MON, Number.NaN), tennis("2026-12-08", -30), tennis(TODAY, 0)];
    expect(effortPoints([tennis(MON, 60), ...bad])).toBe(408);
    expect(weekConsistency(bad, MON, TODAY, 1).activeDays).toBe(0);
    expect(tennisSummary(bad, MON, TODAY).sessions).toBe(0);
  });

  it("10 km en 5 min no es 'élite': cae a la intensidad registrada", () => {
    expect(sessionMet(swim(MON, 10000, 5, "easy"))).toMatchObject({ met: 5.8, basis: "intensity" });
  });

  it("una intensidad fuera del enum cae a moderado", () => {
    expect(sessionMet(log(MON, "tennis", 60, { intensity: "brutal" as Intensity }))).toMatchObject({ met: 6.8, basis: "default" });
    expect(tennisSummary([log(MON, "tennis", 60, { intensity: "brutal" as Intensity })], MON, TODAY).minutesByIntensity).toEqual({
      easy: 0, moderate: 60, hard: 0,
    });
  });

  it("meta de días fuera de 1–7 nunca se cumple; maxWeeks ≤ 0 da racha 0", () => {
    const logs = activeWeek(MON, 3);
    for (const t of [0, 8, Number.NaN, 2.5]) expect(weekConsistency(logs, MON, TODAY, t).met).toBe(false);
    expect(consistencyStreak(logs, TODAY, 0)).toBe(0);
    expect(consistencyStreak(logs, TODAY, 2, 0)).toBe(0);
  });

  it("una semana que cruza el año", () => {
    const logs = [tennis("2026-12-28", 60), tennis("2027-01-01", 60)];
    expect(weekConsistency(logs, "2026-12-28", "2027-01-01", 2)).toEqual({ activeDays: 2, targetDays: 2, met: true });
  });
});

describe("tennisSummary", () => {
  it("cuenta las sesiones de tenis de la semana hasta hoy y suma minutos por intensidad", () => {
    const logs = [
      tennis(MON, 60, "hard"),
      tennis("2026-12-08", 45), // sin intensidad → moderate
      tennis(TODAY, 30, "easy"),
      swim(TODAY, 1000, 30), // otro deporte
      tennis("2026-12-10", 90, "hard"), // futuro
      tennis("2026-12-06", 90, "easy"), // semana anterior
    ];
    expect(tennisSummary(logs, MON, TODAY)).toEqual({
      sessions: 3,
      minutesByIntensity: { easy: 30, moderate: 45, hard: 60 },
    });
  });

  it("sin tenis en la semana entrega 0 sesiones y 0 minutos en cada intensidad", () => {
    expect(tennisSummary([], MON, TODAY)).toEqual({
      sessions: 0,
      minutesByIntensity: { easy: 0, moderate: 0, hard: 0 },
    });
  });
});

describe("swimBand", () => {
  it("índice del tramo de velocidad, o null si el ritmo no es válido", () => {
    expect(swimBand(1500, 40)).toBe(0);
    expect(swimBand(2000, 40)).toBe(1);
    expect(swimBand(3000, 40)).toBe(2);
    expect(swimBand(10000, 5)).toBeNull();
  });
});

describe("sportWeekComparison", () => {
  // Hoy es miércoles: las semanas anteriores (11-30, 11-23, 11-16, 11-09) se cortan de lunes a miércoles.
  it("natación en metros: suma solo distancias con ritmo válido y compara con las 4 semanas anteriores", () => {
    const logs = [
      swim(MON, 1500, 40),
      swim(TODAY, 2000, 50), // hoy cuenta
      swim("2026-12-10", 1000, 25), // futuro
      swim("2026-12-08", undefined, 45), // sin distancia: aporta 0 metros
      swim("2026-12-08", 10000, 5), // más rápido que el récord mundial: aporta 0
      swim("2026-12-08", 1000, Number.NaN), // duración inválida
      swim("2026-12-08", 1000, 700), // duración sobre el máximo creíble
      tennis(MON, 60), // otro deporte
      swim("2026-12-01", 1000, 25), // semana 11-30, martes: 1000
      swim("2026-12-06", 800, 20), // semana 11-30, domingo: después del miércoles, no entra
      // semana 11-23: sin natación → cuenta como 0
      swim("2026-11-18", 1200, 30), // semana 11-16, miércoles: 1200
      swim("2026-11-09", 600, 15), // semana 11-09, lunes: 600 (primera natación)
    ];
    // (1000 + 0 + 1200 + 600) / 4 = 700
    expect(sportWeekComparison(logs, "swimming", "meters", MON, TODAY)).toEqual({ current: 3500, avgPrev4: 700, weeksCounted: 4 });
  });

  it("tenis en minutos: suma la duración de esta semana hasta hoy, ignorando otros deportes, futuros e inválidos", () => {
    const logs = [
      tennis(MON, 60),
      tennis(TODAY, 30),
      tennis("2026-12-10", 90), // futuro
      tennis("2026-12-08", Number.NaN), // inválido
      tennis("2026-12-08", -20), // inválido
      swim(MON, 1500, 40), // otro deporte
      log("2026-12-08", "running", 30), // otro deporte
    ];
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 90, avgPrev4: null, weeksCounted: 0 });
  });

  it("las semanas en 0 cuentan desde la primera actividad de ese deporte", () => {
    const logs = [tennis(MON, 60), tennis("2026-11-10", 60)]; // semana 11-09: 60; 11-16, 11-23 y 11-30 en 0
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 60, avgPrev4: 15, weeksCounted: 4 });
  });

  it("una actividad de otro deporte antes no adelanta la primera actividad del deporte pedido", () => {
    const logs = [
      tennis(MON, 60),
      tennis("2026-12-02", 45), // semana 11-30, miércoles: 45
      tennis("2026-12-03", 60), // semana 11-30, jueves: no entra
      tennis("2026-11-24", 75), // semana 11-23, martes: 75 (primer tenis)
      swim("2026-11-10", 1000, 30), // natación anterior: no hace contar las semanas 11-16 ni 11-09
    ];
    // (45 + 75) / 2 = 60
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 60, avgPrev4: 60, weeksCounted: 2 });
  });

  it("un domingo de la semana anterior no suma (corte en miércoles), pero esa semana sí entra al promedio en 0", () => {
    const logs = [tennis(MON, 60), tennis("2026-12-06", 90)];
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 60, avgPrev4: 0, weeksCounted: 1 });
  });

  it("redondea el promedio de las semanas anteriores", () => {
    const logs = [tennis("2026-12-01", 45), tennis("2026-11-24", 50)]; // (45 + 50) / 2 = 47,5
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 0, avgPrev4: 48, weeksCounted: 2 });
  });

  it("una semana vacía y sin historial da 0 y promedio null", () => {
    expect(sportWeekComparison([], "swimming", "meters", MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
    expect(sportWeekComparison([], "tennis", "minutes", MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("solo con actividad de otro deporte en semanas previas el promedio es null", () => {
    const logs = [swim(MON, 1000, 25), swim("2026-12-01", 1000, 25)];
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("duraciones inválidas no suman ni cuentan como primera actividad", () => {
    const logs = [tennis(MON, 60), tennis("2026-11-10", Number.NaN), tennis("2026-11-11", 0), tennis("2026-11-12", 601)];
    expect(sportWeekComparison(logs, "tennis", "minutes", MON, TODAY)).toEqual({ current: 60, avgPrev4: null, weeksCounted: 0 });
  });
});

describe("fillRatio", () => {
  it("devuelve valor / referencia cuando está entre 0 y 1", () => {
    expect(fillRatio(500, 1000)).toBeCloseTo(0.5, 10);
    expect(fillRatio(30, 120)).toBeCloseTo(0.25, 10);
  });

  it("valor igual a la referencia da 1 y valor 0 da 0", () => {
    expect(fillRatio(1000, 1000)).toBe(1);
    expect(fillRatio(0, 1000)).toBe(0);
  });

  it("un valor sobre la referencia se acota a 1", () => {
    expect(fillRatio(2500, 1000)).toBe(1);
  });

  it.each([
    ["referencia null", 500, null],
    ["referencia negativa", 500, -100],
    ["referencia NaN", 500, Number.NaN],
    ["valor negativo", -50, 1000],
    ["valor NaN", Number.NaN, 1000],
  ] as const)("devuelve 0 con %s", (_label, value, reference) => {
    expect(fillRatio(value, reference)).toBe(0);
  });
});

describe("consistencyOutlook (proyección honesta de la constancia)", () => {
  it("ya cumplida", () => {
    expect(consistencyOutlook(3, 3, 2)).toEqual({ met: true, needed: 0, reachable: true, maxDays: 5 });
  });
  it("alcanzable con lo que queda planificado", () => {
    expect(consistencyOutlook(1, 3, 2)).toEqual({ met: false, needed: 2, reachable: true, maxDays: 3 });
  });
  it("no alcanzable aunque cumpla todo", () => {
    expect(consistencyOutlook(1, 4, 1)).toEqual({ met: false, needed: 3, reachable: false, maxDays: 2 });
  });
  it("entradas inválidas se acotan (nunca negativas)", () => {
    expect(consistencyOutlook(-1, 3, Number.NaN)).toEqual({ met: false, needed: 3, reachable: false, maxDays: 0 });
  });
});

describe("revisión 3a-4", () => {
  it("fillRatio: referencia 0 con algo hecho = superaste el promedio (llena)", () => {
    expect(fillRatio(60, 0)).toBe(1);
    expect(fillRatio(0, 0)).toBe(0);
    expect(fillRatio(60, null)).toBe(0);
  });

  it("consistencyOutlook valida la meta como weekConsistency (1–7)", () => {
    expect(consistencyOutlook(2, 0, 1)).toEqual({ met: false, needed: 0, reachable: false, maxDays: 3 });
    expect(consistencyOutlook(2, 8, 5)).toEqual({ met: false, needed: 0, reachable: false, maxDays: 7 });
    expect(consistencyOutlook(3, 3, 0)).toEqual({ met: true, needed: 0, reachable: true, maxDays: 3 });
  });

  it("sportWeekComparison en metros: la primera actividad es la primera con distancia", () => {
    const logs = [
      swim("2026-11-10", undefined, 45), // semana 11-09: sin distancia, no inicia el conteo de metros
      swim("2026-11-24", 1000, 25), // semana 11-23
      swim(MON, 1500, 40),
    ];
    // Previas contadas: 11-23 (1000) y 11-30 (0) → promedio 500, 2 semanas
    expect(sportWeekComparison(logs, "swimming", "meters", MON, TODAY)).toEqual({ current: 1500, avgPrev4: 500, weeksCounted: 2 });
  });

  it("constancia en vivo: suma hoy, valida la meta y acota la racha", () => {
    const base = { targetDays: 3, activeBeforeToday: 2, streakBefore: 4, futureDays: 1 };
    expect(liveConsistency(base, { todayActive: true, todayPending: false })).toEqual({ activeDays: 3, targetDays: 3, met: true, streak: 5, remainingDays: 1 });
    expect(liveConsistency(base, { todayActive: false, todayPending: true })).toEqual({ activeDays: 2, targetDays: 3, met: false, streak: 4, remainingDays: 2 });
    expect(liveConsistency({ ...base, streakBefore: 52 }, { todayActive: true, todayPending: false }).streak).toBe(52);
    expect(liveConsistency({ ...base, targetDays: 0 }, { todayActive: true, todayPending: false }).met).toBe(false);
  });

  it("consistencyBase: días antes de hoy y racha sin la semana en curso", () => {
    const logs = [...activeWeek("2026-11-30", 3), log(MON, "running", 30), log(TODAY, "running", 30)];
    expect(consistencyBase(logs, MON, TODAY, 2)).toEqual({ targetDays: 2, activeBeforeToday: 1, streakBefore: 1 });
    expect(consistencyBase([], MON, MON, 2)).toEqual({ targetDays: 2, activeBeforeToday: 0, streakBefore: 0 });
  });
});

/**
 * Meta por semana en la constancia (ADR 0018 §4; decisión del dueño, 9 dic 2026).
 * Si una semana tiene meta propia (perfil + ajuste de la semana, ya acotado 0–7), esa semana se evalúa con ella,
 * tanto su constancia como la racha. Las semanas sin entrada usan la meta del perfil.
 * `weekTargets` es opcional: sin él, todo queda igual que antes.
 * Una semana con meta 0 es una semana libre: como weekConsistency nunca da por cumplida una meta fuera de 1–7,
 * NO suma y, si ya terminó, corta la racha (igual que antes). La semana en curso no cumplida no corta la racha.
 */
describe("meta por semana en la constancia (weekTargets)", () => {
  const W = (n: number) => addDays(MON, -7 * n); // lunes de n semanas atrás
  const PROFILE = 3;

  describe("compatibilidad: sin weekTargets el resultado es el de siempre", () => {
    const histories: SessionLog[][] = [
      [],
      [...activeWeek(W(1), 3), ...activeWeek(W(2), 3), ...activeWeek(MON, 1)],
      [...activeWeek(W(1), 3), ...activeWeek(W(2), 2), ...activeWeek(W(3), 3), ...activeWeek(MON, 3)],
      [...activeWeek(W(1), 2), ...activeWeek(W(2), 3), ...activeWeek(MON, 3)],
      Array.from({ length: 6 }, (_, i) => activeWeek(W(i + 1), 4)).flat(),
    ];

    it("consistencyStreak da lo mismo sin el parámetro, con undefined y con un objeto vacío", () => {
      for (const logs of histories) {
        const before = consistencyStreak(logs, TODAY, PROFILE);
        expect(consistencyStreak(logs, TODAY, PROFILE, 52, undefined)).toBe(before);
        expect(consistencyStreak(logs, TODAY, PROFILE, 52, {})).toBe(before);
      }
    });

    it("consistencyBase da lo mismo sin el parámetro, con undefined y con un objeto vacío", () => {
      for (const logs of histories) {
        const before = consistencyBase(logs, MON, TODAY, PROFILE);
        expect(consistencyBase(logs, MON, TODAY, PROFILE, undefined)).toEqual(before);
        expect(consistencyBase(logs, MON, TODAY, PROFILE, {})).toEqual(before);
      }
    });
  });

  describe("consistencyStreak", () => {
    it("si la meta de la semana en curso baja de 3 a 2 y lleva 2 días, la semana cuenta y suma a la racha", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(MON, 2)];
      expect(consistencyStreak(logs, TODAY, PROFILE)).toBe(1);
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [MON]: 2 })).toBe(2);
    });

    it("una semana pasada con meta 2 y 2 días mantiene la racha aunque la meta del perfil sea 3", () => {
      const logs = [...activeWeek(W(1), 2), ...activeWeek(W(2), 3)];
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(1)]: 2 })).toBe(2);
    });

    it("una semana pasada sin entrada y con 2 días se evalúa con la meta del perfil (3) y corta la racha", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(W(2), 2), ...activeWeek(W(3), 3)];
      // W(3) tiene meta 2 propia, pero W(2) no tiene entrada: 2 < 3 corta la racha ahí.
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(3)]: 2 })).toBe(1);
    });

    it("la meta de cada semana se usa solo en esa semana", () => {
      // W(1) meta 2 con 2 días (cumple); W(2) meta 4 con 3 días (no cumple) → racha 1.
      const logs = [...activeWeek(W(1), 2), ...activeWeek(W(2), 3), ...activeWeek(W(3), 3)];
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(1)]: 2, [W(2)]: 4 })).toBe(1);
    });

    it("una semana pasada con meta 0 es semana libre: no suma y corta la racha aunque tenga días activos", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(W(2), 3)];
      expect(consistencyStreak(logs, TODAY, PROFILE)).toBe(2);
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(1)]: 0 })).toBe(0);
    });

    it("la semana en curso con meta 0 no suma, pero tampoco corta la racha (sigue en progreso)", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(W(2), 3), ...activeWeek(MON, 3)];
      expect(consistencyStreak(logs, TODAY, PROFILE)).toBe(3);
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [MON]: 0 })).toBe(2);
    });

    it("si la meta de la semana en curso sube a 4 y lleva 3 días, todavía no está cumplida (no suma ni corta)", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(MON, 3)];
      expect(consistencyStreak(logs, TODAY, PROFILE)).toBe(2);
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [MON]: 4 })).toBe(1);
    });

    it("una semana con meta subida que no se alcanzó corta la racha aunque cumpla la meta del perfil", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(W(2), 3)];
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(1)]: 4 })).toBe(0);
    });

    it("metas no enteras o fuera de 1–7 nunca se cumplen (igual que weekConsistency) y cortan la racha", () => {
      const logs = [...activeWeek(W(1), 7), ...activeWeek(W(2), 3)];
      for (const bad of [2.5, -1, 8, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(1)]: bad })).toBe(0);
      }
    });

    it("una entrada para una semana futura o anterior al corte no cambia la racha", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(W(2), 1), ...activeWeek(W(3), 2)];
      // W(2) corta la racha; la meta 2 de W(3) no la revive. La semana siguiente no se mira.
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, { [W(3)]: 2, [addDays(MON, 7)]: 1 })).toBe(1);
    });

    it("respeta el tope maxWeeks también con metas por semana", () => {
      const logs = Array.from({ length: 10 }, (_, i) => activeWeek(W(i + 1), 2)).flat();
      const targets = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [W(i + 1), 2]));
      expect(consistencyStreak(logs, TODAY, PROFILE, 4, targets)).toBe(4);
      expect(consistencyStreak(logs, TODAY, PROFILE, 52, targets)).toBe(10);
    });
  });

  describe("consistencyBase y liveConsistency", () => {
    it("targetDays es la meta de la semana en curso; activeBeforeToday no cambia", () => {
      const logs = [...activeWeek(W(1), 3), log(MON, "running", 30)];
      expect(consistencyBase(logs, MON, TODAY, PROFILE, { [MON]: 2 })).toEqual({
        targetDays: 2,
        activeBeforeToday: 1,
        streakBefore: 1,
      });
    });

    it("sin entrada para la semana en curso, targetDays es la meta del perfil", () => {
      const logs = [...activeWeek(W(1), 2)];
      expect(consistencyBase(logs, MON, TODAY, PROFILE, { [W(1)]: 2 })).toEqual({
        targetDays: PROFILE,
        activeBeforeToday: 0,
        streakBefore: 1,
      });
    });

    it("streakBefore usa la meta de cada semana y no cuenta la semana en curso aunque ya esté cumplida", () => {
      // W(1) meta 2 con 2 días, W(2) con 3 días; la actual ya cumplió su meta 2 (lunes y martes).
      const logs = [...activeWeek(W(1), 2), ...activeWeek(W(2), 3), ...activeWeek(MON, 2)];
      expect(consistencyBase(logs, MON, TODAY, PROFILE, { [MON]: 2, [W(1)]: 2 })).toEqual({
        targetDays: 2,
        activeBeforeToday: 2,
        streakBefore: 2,
      });
    });

    it("con la meta bajada a 2, registrar hoy el segundo día cumple la semana en vivo y suma a la racha", () => {
      const logs = [...activeWeek(W(1), 3), log(MON, "running", 30)];
      const base = consistencyBase(logs, MON, TODAY, PROFILE, { [MON]: 2 });
      expect(liveConsistency({ ...base, futureDays: 0 }, { todayActive: true, todayPending: false })).toEqual({
        activeDays: 2,
        targetDays: 2,
        met: true,
        streak: 2,
        remainingDays: 0,
      });
    });

    it("con la meta subida a 4, tres días en vivo todavía no cumplen", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(MON, 2)];
      const base = consistencyBase(logs, MON, TODAY, PROFILE, { [MON]: 4 });
      expect(base).toEqual({ targetDays: 4, activeBeforeToday: 2, streakBefore: 1 });
      expect(liveConsistency({ ...base, futureDays: 1 }, { todayActive: true, todayPending: false })).toEqual({
        activeDays: 3,
        targetDays: 4,
        met: false,
        streak: 1,
        remainingDays: 1,
      });
    });

    it("con meta 0 en la semana en curso (semana libre), en vivo nunca se marca cumplida", () => {
      const logs = [...activeWeek(W(1), 3), ...activeWeek(MON, 2)];
      const base = consistencyBase(logs, MON, TODAY, PROFILE, { [MON]: 0 });
      expect(base).toEqual({ targetDays: 0, activeBeforeToday: 2, streakBefore: 1 });
      expect(liveConsistency({ ...base, futureDays: 0 }, { todayActive: true, todayPending: false }).met).toBe(false);
    });
  });
});

/**
 * sportIntensitySummary: generalización de tennisSummary a cualquier deporte.
 * Mismas reglas: logs válidos (isValidLog) del deporte pedido entre weekStart y hoy (inclusive);
 * intensidad ausente o fuera del enum cuenta como "moderate". tennisSummary no cambia.
 */
describe("sportIntensitySummary", () => {
  const ZERO = { easy: 0, moderate: 0, hard: 0 };
  const football = (date: string, durationMin: number, intensity?: Intensity): SessionLog =>
    log(date, "football", durationMin, { intensity });

  it("cuenta las sesiones de fútbol de la semana y suma sus minutos por intensidad", () => {
    const logs = [football(MON, 90, "hard"), football("2026-12-08", 60, "easy"), football(TODAY, 45, "moderate")];
    expect(sportIntensitySummary(logs, "football", MON, TODAY)).toEqual({
      sessions: 3,
      minutesByIntensity: { easy: 60, moderate: 45, hard: 90 },
    });
  });

  it("ignora los logs de otros deportes", () => {
    const logs = [football(MON, 90, "hard"), tennis(MON, 60, "hard"), swim(TODAY, 1000, 30, "easy"), log(TODAY, "running", 40)];
    expect(sportIntensitySummary(logs, "football", MON, TODAY)).toEqual({
      sessions: 1,
      minutesByIntensity: { easy: 0, moderate: 0, hard: 90 },
    });
  });

  it("ignora fechas antes del inicio de la semana y después de hoy, pero incluye ambos bordes", () => {
    const logs = [
      football("2026-12-06", 90, "easy"), // domingo de la semana anterior
      football(MON, 30, "easy"), // borde: lunes cuenta
      football(TODAY, 40, "hard"), // borde: hoy cuenta
      football("2026-12-10", 90, "hard"), // futuro
    ];
    expect(sportIntensitySummary(logs, "football", MON, TODAY)).toEqual({
      sessions: 2,
      minutesByIntensity: { easy: 30, moderate: 0, hard: 40 },
    });
  });

  it("ignora logs inválidos (duración 0, negativa o NaN)", () => {
    const logs = [football(MON, 0, "hard"), football("2026-12-08", -30, "easy"), football(TODAY, Number.NaN), football(TODAY, 50, "easy")];
    expect(sportIntensitySummary(logs, "football", MON, TODAY)).toEqual({
      sessions: 1,
      minutesByIntensity: { easy: 50, moderate: 0, hard: 0 },
    });
  });

  it("sin intensidad o con una intensidad fuera del enum cuenta como moderado", () => {
    const logs = [football(MON, 60), log(TODAY, "football", 30, { intensity: "brutal" as Intensity })];
    expect(sportIntensitySummary(logs, "football", MON, TODAY)).toEqual({
      sessions: 2,
      minutesByIntensity: { easy: 0, moderate: 90, hard: 0 },
    });
  });

  it("una lista vacía entrega 0 sesiones y 0 minutos en cada intensidad", () => {
    expect(sportIntensitySummary([], "football", MON, TODAY)).toEqual({ sessions: 0, minutesByIntensity: ZERO });
  });

  it("sin logs del deporte pedido entrega ceros aunque haya otros deportes", () => {
    expect(sportIntensitySummary([tennis(MON, 60, "hard")], "football", MON, TODAY)).toEqual({ sessions: 0, minutesByIntensity: ZERO });
  });

  it("con 'tennis' da exactamente lo mismo que tennisSummary en una mezcla de casos", () => {
    const logs = [
      tennis(MON, 60, "hard"),
      tennis("2026-12-08", 45), // sin intensidad
      tennis(TODAY, 30, "easy"),
      log(TODAY, "tennis", 20, { intensity: "brutal" as Intensity }),
      tennis(TODAY, 0, "hard"), // inválido
      tennis("2026-12-10", 90, "hard"), // futuro
      tennis("2026-12-06", 90, "easy"), // semana anterior
      football(MON, 90, "hard"),
      swim(TODAY, 1000, 30),
    ];
    for (const [ws, t] of [[MON, TODAY], [MON, MON], ["2026-11-30", "2026-12-06"]] as const) {
      expect(sportIntensitySummary(logs, "tennis", ws, t)).toEqual(tennisSummary(logs, ws, t));
    }
    expect(sportIntensitySummary([], "tennis", MON, TODAY)).toEqual(tennisSummary([], MON, TODAY));
  });

  it.each(["gym", "hiking", "running", "bodyweight", "swimming"])("funciona para el deporte '%s'", (sportId) => {
    const logs = [
      log(MON, sportId, 40, { intensity: "easy" }),
      log("2026-12-08", sportId, 25), // sin intensidad → moderado
      log(TODAY, sportId, 35, { intensity: "hard" }),
      log("2026-12-10", sportId, 60, { intensity: "hard" }), // futuro
      football(MON, 90, "hard"), // otro deporte
    ];
    expect(sportIntensitySummary(logs, sportId, MON, TODAY)).toEqual({
      sessions: 3,
      minutesByIntensity: { easy: 40, moderate: 25, hard: 35 },
    });
  });
});
