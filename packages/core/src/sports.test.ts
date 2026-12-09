// Deportes nuevos (ADR 0019, investigación sección 6): MET de fútbol, trekking y gimnasio; velocidad del trote;
// pendiente del trekking; plausibilidad de distancia y desnivel; "qué trabaja" de fútbol, trekking y trote.
import { describe, expect, it } from "vitest";
import * as metrics from "./metrics";
import * as postSession from "./post-session";
import * as core from "./index";
import type { SessionLog } from "./types";

const { MET_TABLE, sessionMet } = metrics;
const { postSessionCard, SPORT_WORKED } = postSession;

// Exportaciones nuevas (aún no existen: se leen del módulo para que el archivo cargue y cada test falle por sí solo).
const m = metrics as unknown as Record<string, any>;
const runSpeed = (distanceM: number, durationMin: number): { kmh: number; secPerKm: number } | null =>
  m.runSpeed(distanceM, durationMin);
const distancePlausible = (sportId: string, distanceM: number, durationMin: number): boolean =>
  m.distancePlausible(sportId, distanceM, durationMin);
const elevationPlausible = (elevationGainM: number, distanceM: number | null): boolean =>
  m.elevationPlausible(elevationGainM, distanceM);

const D = "2026-12-09";
const log = (sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date: D,
  sportId,
  durationMin,
  source: "manual",
  ...extra,
});

describe("deportes nuevos — exportaciones", () => {
  it("las funciones y constantes nuevas se re-exportan desde el índice del paquete", () => {
    const c = core as unknown as Record<string, unknown>;
    for (const name of [
      "runSpeed",
      "RUN_SPEED_BANDS",
      "MAX_RUN_KMH",
      "HIKE_GRADE_BANDS",
      "distancePlausible",
      "elevationPlausible",
      "MAX_ELEVATION_GAIN_M",
    ]) {
      expect(m[name], name).toBeDefined();
      expect(c[name], name).toBe(m[name]);
    }
  });

  it("MAX_RUN_KMH es 25 y MAX_ELEVATION_GAIN_M es 9000", () => {
    expect(m.MAX_RUN_KMH).toBe(25);
    expect(m.MAX_ELEVATION_GAIN_M).toBe(9000);
  });
});

describe("MET_TABLE — filas nuevas de la investigación 6.1", () => {
  it("fútbol: suave y moderado usan la fila casual (7,0) e intenso la competitiva (9,5)", () => {
    expect(MET_TABLE.football).toEqual({
      easy: { met: 7.0, code: "15610" },
      moderate: { met: 7.0, code: "15610" },
      hard: { met: 9.5, code: "15605" },
    });
  });

  it("trekking: 3,8 / 5,3 / 6,0 con los códigos de caminata por cerros y campo traviesa", () => {
    expect(MET_TABLE.hiking).toEqual({
      easy: { met: 3.8, code: "17081" },
      moderate: { met: 5.3, code: "17082" },
      hard: { met: 6.0, code: "17080" },
    });
  });

  it("gimnasio: 3,5 / 5,0 / 6,0 con los códigos de pesas", () => {
    expect(MET_TABLE.gym).toEqual({
      easy: { met: 3.5, code: "02054" },
      moderate: { met: 5.0, code: "02052" },
      hard: { met: 6.0, code: "02050" },
    });
  });

  it("natación, tenis, trote y peso corporal no cambian", () => {
    expect(MET_TABLE.swimming).toEqual({
      easy: { met: 5.8, code: "18240" },
      moderate: { met: 8.0, code: "18290" },
      hard: { met: 9.8, code: "18230" },
    });
    expect(MET_TABLE.tennis).toEqual({
      easy: { met: 4.5, code: "15685" },
      moderate: { met: 6.8, code: "15675" },
      hard: { met: 8.0, code: "15676" },
    });
    expect(MET_TABLE.running).toEqual({
      easy: { met: 6.0, code: "12010" },
      moderate: { met: 7.5, code: "12020" },
      hard: { met: 9.3, code: "12050" },
    });
    expect(MET_TABLE.bodyweight).toEqual({
      easy: { met: 2.8, code: "02024" },
      moderate: { met: 3.8, code: "02022" },
      hard: { met: 7.5, code: "02020" },
    });
  });

  it("sessionMet usa la intensidad registrada en fútbol, trekking y gimnasio, y moderado por defecto", () => {
    expect(sessionMet(log("football", 60, { intensity: "hard" }))).toEqual({ met: 9.5, code: "15605", basis: "intensity" });
    expect(sessionMet(log("football", 60))).toEqual({ met: 7.0, code: "15610", basis: "default" });
    expect(sessionMet(log("hiking", 120, { intensity: "easy" }))).toEqual({ met: 3.8, code: "17081", basis: "intensity" });
    expect(sessionMet(log("gym", 60, { intensity: "moderate" }))).toEqual({ met: 5.0, code: "02052", basis: "intensity" });
    expect(sessionMet(log("gym", 60))).toEqual({ met: 5.0, code: "02052", basis: "default" });
  });
});

describe("RUN_SPEED_BANDS — filas de 'correr a X mph'", () => {
  it("coinciden exactamente con la investigación y van en orden creciente de velocidad", () => {
    expect(m.RUN_SPEED_BANDS).toEqual([
      { minKmh: 6.4, met: 6.5, code: "12028" },
      { minKmh: 6.9, met: 7.8, code: "12029" },
      { minKmh: 8.0, met: 8.5, code: "12030" },
      { minKmh: 8.9, met: 9.0, code: "12045" },
      { minKmh: 9.7, met: 9.3, code: "12050" },
      { minKmh: 10.8, met: 10.5, code: "12060" },
      { minKmh: 11.3, met: 11.0, code: "12070" },
      { minKmh: 12.1, met: 11.8, code: "12080" },
      { minKmh: 12.9, met: 12.0, code: "12090" },
      { minKmh: 13.8, met: 12.5, code: "12100" },
      { minKmh: 14.5, met: 13.0, code: "12110" },
      { minKmh: 15.0, met: 14.8, code: "12115" },
      { minKmh: 17.7, met: 16.8, code: "12130" },
      { minKmh: 19.3, met: 18.5, code: "12132" },
      { minKmh: 20.9, met: 19.8, code: "12134" },
      { minKmh: 22.5, met: 23.0, code: "12135" },
    ]);
    const mins = (m.RUN_SPEED_BANDS as { minKmh: number }[]).map((b) => b.minKmh);
    expect([...mins].sort((a, b) => a - b)).toEqual(mins);
  });
});

describe("runSpeed — velocidad y ritmo del trote", () => {
  it("5 km en 30 min son 10 km/h y 6:00 min/km (360 s/km)", () => {
    expect(runSpeed(5000, 30)).toEqual({ kmh: 10, secPerKm: 360 });
  });

  it("10 km en 50 min son 12 km/h y 300 s/km", () => {
    const r = runSpeed(10000, 50)!;
    expect(r.kmh).toBeCloseTo(12, 10);
    expect(r.secPerKm).toBeCloseTo(300, 10);
  });

  it("acepta justo 25 km/h (el tope)", () => {
    expect(runSpeed(25000, 60)).not.toBeNull();
  });

  it("devuelve null sobre 25 km/h (error de ingreso)", () => {
    expect(runSpeed(26000, 60)).toBeNull();
    expect(runSpeed(25001, 60)).toBeNull();
  });

  it("devuelve null con distancia o duración cero, negativa o no finita", () => {
    expect(runSpeed(0, 30)).toBeNull();
    expect(runSpeed(-5000, 30)).toBeNull();
    expect(runSpeed(5000, 0)).toBeNull();
    expect(runSpeed(5000, -30)).toBeNull();
    expect(runSpeed(Number.NaN, 30)).toBeNull();
    expect(runSpeed(5000, Number.NaN)).toBeNull();
    expect(runSpeed(Number.POSITIVE_INFINITY, 30)).toBeNull();
    expect(runSpeed(5000, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("sessionMet — trote con distancia (velocidad)", () => {
  const run = (distanceM: number | undefined, durationMin: number, intensity?: "easy" | "moderate" | "hard") =>
    sessionMet(log("running", durationMin, { ...(distanceM === undefined ? {} : { distanceM }), ...(intensity ? { intensity } : {}) }));

  it("5 km en 30 min (10 km/h) usa la fila de 9,7 km/h: 9,3 (12050), por velocidad", () => {
    expect(run(5000, 30, "easy")).toEqual({ met: 9.3, code: "12050", basis: "speed" });
  });

  it("justo 8,0 km/h usa la fila de 8,0: 8,5 (12030)", () => {
    expect(run(8000, 60)).toEqual({ met: 8.5, code: "12030", basis: "speed" });
  });

  it("7,99 km/h no alcanza la fila de 8,0: usa la de 6,9 → 7,8 (conservador)", () => {
    expect(run(7990, 60)).toEqual({ met: 7.8, code: "12029", basis: "speed" });
  });

  it("justo 6,4 km/h usa la fila más lenta: 6,5 (12028)", () => {
    expect(run(6400, 60)).toEqual({ met: 6.5, code: "12028", basis: "speed" });
  });

  it("25 km/h (plausible) usa la fila más rápida: 23,0 (12135)", () => {
    expect(run(25000, 60)).toEqual({ met: 23.0, code: "12135", basis: "speed" });
  });

  it("bajo 6,4 km/h usa la intensidad registrada", () => {
    expect(run(6000, 60, "easy")).toEqual({ met: 6.0, code: "12010", basis: "intensity" });
  });

  it("bajo 6,4 km/h y sin intensidad usa moderado por defecto", () => {
    expect(run(6000, 60)).toEqual({ met: 7.5, code: "12020", basis: "default" });
  });

  it("26 km/h no es plausible: usa la intensidad registrada", () => {
    expect(run(26000, 60, "hard")).toEqual({ met: 9.3, code: "12050", basis: "intensity" });
  });

  it("más de 100 km no es plausible aunque la velocidad sí: usa la intensidad", () => {
    expect(run(100001, 600, "moderate")).toEqual({ met: 7.5, code: "12020", basis: "intensity" });
  });

  it("sin distancia usa la intensidad (como hoy)", () => {
    expect(run(undefined, 30, "hard")).toEqual({ met: 9.3, code: "12050", basis: "intensity" });
  });
});

describe("HIKE_GRADE_BANDS — filas de 'subir cerros sin carga'", () => {
  it("coinciden exactamente con la investigación", () => {
    expect(m.HIKE_GRADE_BANDS).toEqual([
      { maxGradePct: 5, met: 5.3, code: "17034" },
      { maxGradePct: 10, met: 7.0, code: "17035" },
      { maxGradePct: 20, met: 8.8, code: "17036" },
      { maxGradePct: Number.POSITIVE_INFINITY, met: 8.5, code: "17038" },
    ]);
  });
});

describe("sessionMet — trekking con distancia y desnivel (pendiente)", () => {
  const hike = (distanceM: number | undefined, elevationGainM: number | undefined, durationMin = 180, intensity?: "easy" | "moderate" | "hard") =>
    sessionMet(
      log("hiking", durationMin, {
        ...(distanceM === undefined ? {} : { distanceM }),
        ...(elevationGainM === undefined ? {} : { elevationGainM }),
        ...(intensity ? { intensity } : {}),
      }),
    );

  it("10 km con 500 m (5%) usa 5,3 (17034), por pendiente", () => {
    expect(hike(10000, 500)).toEqual({ met: 5.3, code: "17034", basis: "grade" });
  });

  it("sin desnivel (0 m, 0%) usa la primera fila: 5,3", () => {
    expect(hike(10000, 0)).toEqual({ met: 5.3, code: "17034", basis: "grade" });
  });

  it("5,01% pasa a la fila siguiente: 7,0 (17035)", () => {
    expect(hike(10000, 501)).toEqual({ met: 7.0, code: "17035", basis: "grade" });
  });

  it("8 km con 800 m (justo 10%) usa 7,0", () => {
    expect(hike(8000, 800)).toEqual({ met: 7.0, code: "17035", basis: "grade" });
  });

  it("15% usa 8,8 (17036)", () => {
    expect(hike(10000, 1500)).toEqual({ met: 8.8, code: "17036", basis: "grade" });
  });

  it("justo 20% sigue en 8,8", () => {
    expect(hike(10000, 2000)).toEqual({ met: 8.8, code: "17036", basis: "grade" });
  });

  it("25% (pendiente fuerte a paso lento) usa 8,5 (17038)", () => {
    expect(hike(10000, 2500)).toEqual({ met: 8.5, code: "17038", basis: "grade" });
  });

  it("la pendiente manda sobre la intensidad registrada", () => {
    expect(hike(10000, 500, 180, "hard")).toEqual({ met: 5.3, code: "17034", basis: "grade" });
  });

  it("con distancia pero sin desnivel usa la intensidad registrada", () => {
    expect(hike(10000, undefined, 180, "hard")).toEqual({ met: 6.0, code: "17080", basis: "intensity" });
  });

  it("con desnivel pero sin distancia usa la intensidad registrada", () => {
    expect(hike(undefined, 500, 180, "easy")).toEqual({ met: 3.8, code: "17081", basis: "intensity" });
  });

  it("sin distancia, sin desnivel y sin intensidad usa moderado por defecto", () => {
    expect(hike(undefined, undefined)).toEqual({ met: 5.3, code: "17082", basis: "default" });
  });

  it("con distancia cero usa la intensidad (no hay pendiente)", () => {
    expect(hike(0, 500, 180, "easy")).toEqual({ met: 3.8, code: "17081", basis: "intensity" });
  });

  it("con distancia no plausible (20 km/h) usa la intensidad", () => {
    expect(hike(20000, 500, 60, "moderate")).toEqual({ met: 5.3, code: "17082", basis: "intensity" });
  });

  it("la pendiente solo aplica al trekking: el trote con desnivel sigue usando la velocidad", () => {
    expect(sessionMet(log("running", 30, { distanceM: 5000, elevationGainM: 500 }))).toEqual({
      met: 9.3,
      code: "12050",
      basis: "speed",
    });
  });
});

describe("distancePlausible — distancia creíble por deporte", () => {
  it("natación: hasta 130 m/min", () => {
    expect(distancePlausible("swimming", 3900, 30)).toBe(true);
    expect(distancePlausible("swimming", 3901, 30)).toBe(false);
  });

  it("natación: hasta 50 000 m", () => {
    expect(distancePlausible("swimming", 50000, 400)).toBe(true);
    expect(distancePlausible("swimming", 50001, 400)).toBe(false);
  });

  it("trote: hasta 25 km/h", () => {
    expect(distancePlausible("running", 25000, 60)).toBe(true);
    expect(distancePlausible("running", 25001, 60)).toBe(false);
  });

  it("trote: hasta 100 000 m", () => {
    expect(distancePlausible("running", 100000, 600)).toBe(true);
    expect(distancePlausible("running", 100001, 600)).toBe(false);
  });

  it("trekking: hasta 15 km/h", () => {
    expect(distancePlausible("hiking", 15000, 60)).toBe(true);
    expect(distancePlausible("hiking", 15001, 60)).toBe(false);
  });

  it("trekking: hasta 100 000 m", () => {
    expect(distancePlausible("hiking", 100000, 600)).toBe(true);
    expect(distancePlausible("hiking", 100001, 600)).toBe(false);
  });

  it("los demás deportes no tienen distancia: siempre false", () => {
    for (const sport of ["tennis", "football", "gym", "bodyweight", "yoga"]) {
      expect(distancePlausible(sport, 1000, 60), sport).toBe(false);
    }
  });

  it("distancia o duración cero, negativa o no finita no es plausible", () => {
    for (const sport of ["swimming", "running", "hiking"]) {
      expect(distancePlausible(sport, 0, 30), sport).toBe(false);
      expect(distancePlausible(sport, -100, 30), sport).toBe(false);
      expect(distancePlausible(sport, 1000, 0), sport).toBe(false);
      expect(distancePlausible(sport, 1000, -30), sport).toBe(false);
      expect(distancePlausible(sport, Number.NaN, 30), sport).toBe(false);
      expect(distancePlausible(sport, 1000, Number.NaN), sport).toBe(false);
      expect(distancePlausible(sport, Number.POSITIVE_INFINITY, 30), sport).toBe(false);
    }
  });
});

describe("elevationPlausible — desnivel creíble", () => {
  it("acepta enteros de 0 a 9000 m sin distancia", () => {
    expect(elevationPlausible(0, null)).toBe(true);
    expect(elevationPlausible(800, null)).toBe(true);
    expect(elevationPlausible(9000, null)).toBe(true);
  });

  it("rechaza más de 9000 m", () => {
    expect(elevationPlausible(9001, null)).toBe(false);
  });

  it("rechaza negativos, decimales y valores no finitos", () => {
    expect(elevationPlausible(-1, null)).toBe(false);
    expect(elevationPlausible(10.5, null)).toBe(false);
    expect(elevationPlausible(Number.NaN, null)).toBe(false);
    expect(elevationPlausible(Number.POSITIVE_INFINITY, null)).toBe(false);
  });

  it("con distancia, el desnivel no puede superarla (pendiente ≤ 100%)", () => {
    expect(elevationPlausible(500, 10000)).toBe(true);
    expect(elevationPlausible(1000, 1000)).toBe(true);
    expect(elevationPlausible(1001, 1000)).toBe(false);
  });

  it("con distancia, sigue rechazando más de 9000 m", () => {
    expect(elevationPlausible(9001, 50000)).toBe(false);
  });
});

describe("postSessionCard — energía de los deportes nuevos", () => {
  const card = (session: Parameters<typeof postSessionCard>[0]["session"] & { elevationGainM?: number }) =>
    postSessionCard({ session, history: [], weightKg: 70 });

  it("fútbol intenso 60 min, 70 kg: 9,5 MET → 698 kcal, por intensidad", () => {
    expect(card({ date: D, sportId: "football", durationMin: 60, intensity: "hard" }).energy).toEqual({
      kind: "estimate",
      kcal: 698,
      met: 9.5,
      basis: "intensity",
    });
  });

  it("gimnasio moderado 60 min, 70 kg: 5,0 MET → 368 kcal", () => {
    expect(card({ date: D, sportId: "gym", durationMin: 60, intensity: "moderate" }).energy).toEqual({
      kind: "estimate",
      kcal: 368,
      met: 5.0,
      basis: "intensity",
    });
  });

  it("trekking 10 km con 500 m en 180 min, 70 kg: 5,3 MET por pendiente → 1169 kcal", () => {
    // round(5,3 × 3,5 × 70 / 200 × 180) = round(1168,65) = 1169
    expect(card({ date: D, sportId: "hiking", durationMin: 180, distanceM: 10000, elevationGainM: 500 }).energy).toEqual({
      kind: "estimate",
      kcal: 1169,
      met: 5.3,
      basis: "grade",
    });
  });

  it("trote 5 km en 30 min, 70 kg: 9,3 MET por velocidad → 342 kcal", () => {
    expect(card({ date: D, sportId: "running", durationMin: 30, distanceM: 5000 }).energy).toEqual({
      kind: "estimate",
      kcal: 342,
      met: 9.3,
      basis: "speed",
    });
  });

  it("sin peso, los deportes nuevos piden el peso", () => {
    for (const sportId of ["football", "hiking", "gym"]) {
      const c = postSessionCard({ session: { date: D, sportId, durationMin: 60 }, history: [], weightKg: null });
      expect(c.energy, sportId).toEqual({ kind: "needs_weight" });
    }
  });
});

describe("SPORT_WORKED — fútbol, trekking y trote", () => {
  const checkStructure = (sportId: string, minGroups: number) => {
    const w = SPORT_WORKED[sportId];
    expect(w, sportId).toBeDefined();
    expect(w!.groups.length).toBeGreaterThanOrEqual(minGroups);
    for (const g of w!.groups) {
      expect(g.label.trim().length).toBeGreaterThan(0);
      expect(g.muscles.length).toBeGreaterThan(0);
      for (const mu of g.muscles) expect(mu.trim().length).toBeGreaterThan(0);
    }
    expect(w!.sources.length).toBeGreaterThan(0);
    for (const s of w!.sources) expect(s).toMatch(/^F\d+$/);
  };

  it("fútbol tiene grupos con músculos y cita F34 y F35", () => {
    checkStructure("football", 1);
    expect(SPORT_WORKED.football!.sources).toEqual(expect.arrayContaining(["F34", "F35"]));
  });

  it("fútbol advierte que la información viene de estudios del pateo", () => {
    const caveat = SPORT_WORKED.football!.caveat;
    expect(caveat).not.toBeNull();
    expect(caveat!.trim().length).toBeGreaterThan(0);
    expect(caveat!.toLowerCase()).toMatch(/pate/);
  });

  it("trekking tiene al menos dos grupos (subir y bajar) y cita F36 y F37", () => {
    checkStructure("hiking", 2);
    expect(SPORT_WORKED.hiking!.sources).toEqual(expect.arrayContaining(["F36", "F37"]));
    const labels = SPORT_WORKED.hiking!.groups.map((g) => g.label.toLowerCase());
    expect(labels.some((l) => /sub/.test(l))).toBe(true);
    expect(labels.some((l) => /baj/.test(l))).toBe(true);
  });

  it("trote tiene grupos con músculos y cita F38", () => {
    checkStructure("running", 1);
    expect(SPORT_WORKED.running!.sources).toContain("F38");
  });

  it("la tarjeta muestra lo que trabaja el fútbol, el trekking y el trote", () => {
    for (const sportId of ["football", "hiking", "running"]) {
      const c = postSessionCard({ session: { date: D, sportId, durationMin: 60 }, history: [], weightKg: 70 });
      expect(c.worked, sportId).toEqual(SPORT_WORKED[sportId]);
      expect(c.worked, sportId).not.toBeNull();
    }
  });

  it("gimnasio y peso corporal no dicen qué trabajan (dependen de los ejercicios)", () => {
    for (const sportId of ["gym", "bodyweight"]) {
      expect(SPORT_WORKED[sportId], sportId).toBeUndefined();
      const c = postSessionCard({ session: { date: D, sportId, durationMin: 45 }, history: [], weightKg: 70 });
      expect(c.worked, sportId).toBeNull();
    }
  });
});

describe("límites de distancia sin errores de redondeo (igual que la base)", () => {
  it("exactamente 25 km/h trotando y 15 km/h en trekking son plausibles", async () => {
    const m = await import("./metrics");
    expect(m.distancePlausible("running", 28750, 69)).toBe(true);
    expect(m.distancePlausible("running", 51250, 123)).toBe(true);
    expect(m.distancePlausible("hiking", 2750, 11)).toBe(true);
    expect(m.runSpeed(28750, 69)).not.toBeNull();
    expect(m.distancePlausible("running", 28751, 69)).toBe(false);
  });
  it("trote de 60 km en 300 min es plausible (sin tope común de 50 km)", async () => {
    const m = await import("./metrics");
    expect(m.distancePlausible("running", 60000, 300)).toBe(true);
  });
});
