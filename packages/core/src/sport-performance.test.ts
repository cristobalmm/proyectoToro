import { describe, expect, it } from "vitest";
import { hikePerformance, runPerformance, sportWeekComparison } from "./metrics";
import type { SessionLog } from "./types";

// Semana de referencia: lunes 2026-12-07; "hoy" es el miércoles 2026-12-09.
// Últimos 28 días: 2026-11-12..2026-12-09. Últimos 56 días: 2026-10-15..2026-12-09.
// 28 días anteriores (tendencia): 2026-10-15..2026-11-11.
const MON = "2026-12-07";
const TODAY = "2026-12-09";

const log = (date: string, sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "tap",
  ...extra,
});
const run = (date: string, distanceM: number | undefined, durationMin: number): SessionLog =>
  log(date, "running", durationMin, { distanceM });
const hike = (date: string, durationMin: number, distanceM?: number, elevationGainM?: number): SessionLog =>
  log(date, "hiking", durationMin, { distanceM, elevationGainM });
const swim = (date: string, distanceM: number | undefined, durationMin: number): SessionLog =>
  log(date, "swimming", durationMin, { distanceM });
const tennis = (date: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog =>
  log(date, "tennis", durationMin, extra);

describe("runPerformance", () => {
  it("sin registros devuelve ceros y ritmos nulos", () => {
    expect(runPerformance([], MON, TODAY)).toEqual({
      weekMeters: 0,
      monthMeters: 0,
      recentSecPerKm: null,
      recentCount: 0,
      bestSecPerKm: null,
      trendSecPerKm: null,
    });
  });

  it("suma metros de la semana y del mes, y calcula ritmo reciente y mejor ritmo ignorando lo que no corresponde", () => {
    const logs = [
      run(MON, 5000, 25), // 300 s/km
      run(TODAY, 10000, 50), // 300 s/km, hoy cuenta
      run("2026-12-01", 5000, 30), // 360 s/km, semana anterior pero dentro del mes
      run("2026-11-20", 8000, 40), // 300 s/km, dentro del mes
      run("2026-12-10", 5000, 20), // futuro (240 s/km): se ignora
      run("2026-12-08", 20000, 30), // 40 km/h: no creíble, se ignora en todo
      run("2026-12-08", 5000, Number.NaN), // duración inválida
      run("2026-12-08", 5000, 700), // duración sobre el máximo creíble
      run("2026-12-08", undefined, 30), // sin distancia
      log("2026-12-08", "hiking", 60, { distanceM: 5000 }), // otro deporte
      swim(MON, 1500, 40), // otro deporte
    ];
    // Últimas 3: 12-01 (5000/30), 12-07 (5000/25), 12-09 (10000/50) → 105 min * 60000 / 20000 m = 315
    expect(runPerformance(logs, MON, TODAY)).toEqual({
      weekMeters: 15000,
      monthMeters: 28000,
      recentSecPerKm: 315,
      recentCount: 3,
      bestSecPerKm: 300,
      trendSecPerKm: null,
    });
  });

  it("el ritmo de un conjunto es tiempo total / distancia total: la salida larga pesa más", () => {
    const logs = [run(MON, 10000, 50), run("2026-12-08", 5000, 30)];
    // (80 * 60 * 1000) / 15000 = 320 (el promedio simple de 300 y 360 daría 330)
    const r = runPerformance(logs, MON, TODAY);
    expect(r.recentSecPerKm).toBe(320);
    expect(r.recentCount).toBe(2);
    expect(r.bestSecPerKm).toBe(300);
  });

  it("5000 m en 25 min da 300 s/km", () => {
    expect(runPerformance([run(MON, 5000, 25)], MON, TODAY)).toMatchObject({ recentSecPerKm: 300, bestSecPerKm: 300, recentCount: 1 });
  });

  it("exactamente 25 km/h se acepta (límite inclusivo)", () => {
    // 25000 m en 60 min = 25 km/h → 144 s/km
    expect(runPerformance([run(TODAY, 25000, 60)], MON, TODAY)).toMatchObject({
      weekMeters: 25000,
      recentSecPerKm: 144,
      bestSecPerKm: 144,
    });
  });

  it("una salida no creíble no cuenta para metros, ritmo reciente ni mejor ritmo", () => {
    const r = runPerformance([run(MON, 20000, 30)], MON, TODAY);
    expect(r).toEqual({
      weekMeters: 0,
      monthMeters: 0,
      recentSecPerKm: null,
      recentCount: 0,
      bestSecPerKm: null,
      trendSecPerKm: null,
    });
  });

  it("solo considera los últimos 56 días para ritmo reciente y mejor ritmo (el día 56 incluido)", () => {
    const logs = [
      run("2026-10-14", 5000, 20), // hace 56 días: fuera (240 s/km)
      run("2026-10-15", 5000, 30), // hace 55 días: dentro (360 s/km)
    ];
    expect(runPerformance(logs, MON, TODAY)).toEqual({
      weekMeters: 0,
      monthMeters: 0,
      recentSecPerKm: 360,
      recentCount: 1,
      bestSecPerKm: 360,
      trendSecPerKm: null,
    });
  });

  it("el mes son los últimos 28 días incluyendo hoy", () => {
    const logs = [run("2026-11-11", 4000, 24), run("2026-11-12", 6000, 36)];
    expect(runPerformance(logs, MON, TODAY).monthMeters).toBe(6000);
  });

  it("el ritmo reciente usa solo las últimas 3 salidas con distancia", () => {
    const logs = [
      run("2026-11-30", 5000, 40), // 480 s/km: la cuarta más reciente, no entra
      run("2026-12-02", 5000, 25),
      run(MON, 5000, 25),
      run(TODAY, 5000, 25),
    ];
    const r = runPerformance(logs, MON, TODAY);
    expect(r.recentSecPerKm).toBe(300);
    expect(r.recentCount).toBe(3);
  });

  it("tendencia: ritmo de los últimos 28 días menos el de los 28 anteriores (negativo = más rápido)", () => {
    const logs = [
      // últimos 28 días: 300 s/km
      run("2026-11-20", 5000, 25),
      run("2026-11-27", 5000, 25),
      run("2026-12-04", 5000, 25),
      // 28 anteriores (10-15..11-11): 360 s/km
      run("2026-10-15", 5000, 30),
      run("2026-10-22", 5000, 30),
      run("2026-11-11", 5000, 30),
    ];
    expect(runPerformance(logs, MON, TODAY).trendSecPerKm).toBe(-60);
  });

  it("la tendencia se redondea", () => {
    const logs = [
      // últimos 28 días: 81 min / 16000 m → 303,75 s/km
      run("2026-11-20", 5000, 25),
      run("2026-11-27", 5000, 25),
      run("2026-12-04", 6000, 31),
      // anteriores: 360 s/km
      run("2026-10-15", 5000, 30),
      run("2026-10-22", 5000, 30),
      run("2026-11-11", 5000, 30),
    ];
    // 303,75 − 360 = −56,25 → −56
    expect(runPerformance(logs, MON, TODAY).trendSecPerKm).toBe(-56);
  });

  it("sin tendencia si un período tiene menos de MIN_SESSIONS_FOR_TREND salidas con distancia válida", () => {
    const logs = [
      run("2026-11-20", 5000, 25),
      run("2026-11-27", 5000, 25),
      run("2026-12-04", 5000, 25),
      run("2026-10-15", 5000, 30),
      run("2026-10-22", 5000, 30),
      run("2026-11-05", undefined, 30), // sin distancia: no suma al mínimo
      run("2026-11-08", 20000, 30), // no creíble: no suma al mínimo
    ];
    expect(runPerformance(logs, MON, TODAY).trendSecPerKm).toBeNull();
  });
});

describe("hikePerformance", () => {
  it("sin registros devuelve todo en 0", () => {
    expect(hikePerformance([], MON, TODAY)).toEqual({
      weekElevationM: 0,
      monthElevationM: 0,
      weekMeters: 0,
      weekSessions: 0,
      weekWithoutElevation: 0,
    });
  });

  it("suma desnivel, metros y sesiones de la semana y desnivel del mes, ignorando lo que no corresponde", () => {
    const logs = [
      hike(MON, 180, 10000, 800), // desnivel 800, 10000 m
      hike(TODAY, 120, undefined, 500), // sin distancia: desnivel 500 válido
      hike("2026-12-08", 90, 6000), // sin desnivel
      hike("2026-12-08", 60, 3000, 4000), // desnivel mayor que la distancia: no válido; distancia sí
      hike("2026-12-10", 60, 3000, 200), // futuro
      hike("2026-12-08", Number.NaN, 3000, 300), // duración inválida
      log("2026-12-08", "running", 30, { distanceM: 5000, elevationGainM: 100 }), // otro deporte
      hike("2026-11-20", 240, 12000, 1200), // dentro del mes, fuera de la semana
      hike("2026-11-11", 200, 10000, 1000), // fuera del mes (hace 28 días)
    ];
    expect(hikePerformance(logs, MON, TODAY)).toEqual({
      weekElevationM: 1300,
      monthElevationM: 2500,
      weekMeters: 19000,
      weekSessions: 4,
      weekWithoutElevation: 2,
    });
  });

  it("una distancia no creíble (más de 15 km/h) no suma metros ni su desnivel", () => {
    const logs = [hike(MON, 60, 20000, 300)];
    expect(hikePerformance(logs, MON, TODAY)).toMatchObject({
      weekElevationM: 0,
      monthElevationM: 0,
      weekMeters: 0,
      weekSessions: 1,
    });
  });

  it("un desnivel no entero o sobre 9000 m no suma y cuenta como sesión sin desnivel", () => {
    const logs = [hike(MON, 120, undefined, 150.5), hike("2026-12-08", 300, undefined, 9500), hike(TODAY, 120, undefined, 9000)];
    expect(hikePerformance(logs, MON, TODAY)).toEqual({
      weekElevationM: 9000,
      monthElevationM: 9000,
      weekMeters: 0,
      weekSessions: 3,
      weekWithoutElevation: 2,
    });
  });
});

describe("sportWeekComparison con trote, trekking y desnivel", () => {
  // Hoy es miércoles: las semanas anteriores (11-30, 11-23, 11-16, 11-09) se cortan de lunes a miércoles.
  it("trote en metros: compara con el promedio de las 4 semanas anteriores cortadas en el mismo día", () => {
    const logs = [
      run(MON, 5000, 25),
      run(TODAY, 10000, 50),
      run("2026-12-08", 20000, 30), // 40 km/h: aporta 0
      run("2026-12-08", undefined, 30), // sin distancia: aporta 0
      run("2026-12-10", 5000, 25), // futuro
      swim(MON, 1500, 40), // otro deporte
      run("2026-12-01", 8000, 40), // semana 11-30, martes: 8000
      run("2026-12-03", 10000, 50), // semana 11-30, jueves: después del miércoles, no entra
      // semana 11-23: sin trote → 0
      run("2026-11-18", 4000, 20), // semana 11-16, miércoles: 4000
      run("2026-11-09", 6000, 30), // semana 11-09, lunes: 6000 (primer trote)
    ];
    // (8000 + 0 + 4000 + 6000) / 4 = 4500
    expect(sportWeekComparison(logs, "running", "meters", MON, TODAY)).toEqual({ current: 15000, avgPrev4: 4500, weeksCounted: 4 });
  });

  it("una distancia de trote no creíble aporta 0 y no adelanta la primera actividad", () => {
    const logs = [
      run(MON, 5000, 25),
      run("2026-11-10", 20000, 30), // 40 km/h: no cuenta como primera actividad
      run("2026-11-24", 3000, 15), // semana 11-23, martes: 3000 (primera válida)
    ];
    // Semanas 11-23 (3000) y 11-30 (0) → 1500
    expect(sportWeekComparison(logs, "running", "meters", MON, TODAY)).toEqual({ current: 5000, avgPrev4: 1500, weeksCounted: 2 });
  });

  it("trekking en metros usa el límite del trekking (15 km/h), no el de natación", () => {
    const logs = [
      hike(MON, 180, 10000),
      hike("2026-12-08", 60, 12000), // 12 km/h: creíble trekking (aunque sería imposible nadando)
      hike("2026-12-08", 60, 20000), // 20 km/h: no creíble, aporta 0
      hike("2026-12-01", 120, 6000), // semana 11-30, martes (primer trekking con distancia)
    ];
    expect(sportWeekComparison(logs, "hiking", "meters", MON, TODAY)).toEqual({ current: 22000, avgPrev4: 6000, weeksCounted: 1 });
  });

  it("en metros, un deporte sin distancia (tenis) siempre aporta 0", () => {
    const logs = [tennis(MON, 60, { distanceM: 1000 }), tennis("2026-12-01", 60, { distanceM: 1000 })];
    expect(sportWeekComparison(logs, "tennis", "meters", MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("trote en minutos sigue contando la duración aunque la distancia no sea creíble", () => {
    const logs = [run(MON, 5000, 25), run("2026-12-08", 20000, 30)];
    expect(sportWeekComparison(logs, "running", "minutes", MON, TODAY)).toEqual({ current: 55, avgPrev4: null, weeksCounted: 0 });
  });

  it("desnivel de trekking: suma solo desniveles creíbles y no cuenta semanas antes del primer desnivel", () => {
    const logs = [
      hike(MON, 180, 10000, 800), // 800
      hike("2026-12-08", 60, undefined, 300), // sin distancia: 300
      hike("2026-12-08", 60, 3000, 4000), // desnivel mayor que la distancia: 0
      hike("2026-12-08", 60, 20000, 300), // distancia no creíble: 0
      hike("2026-12-08", Number.NaN, undefined, 500), // duración inválida: 0
      hike("2026-12-08", 120, undefined, 9500), // sobre 9000 m: 0
      log("2026-12-08", "running", 30, { distanceM: 5000, elevationGainM: 200 }), // otro deporte
      hike("2026-12-10", 120, undefined, 700), // futuro
      hike("2026-12-03", 120, undefined, 900), // semana 11-30, jueves: no entra
      hike("2026-11-24", 150, 8000, 600), // semana 11-23, martes: 600 (primer desnivel)
      hike("2026-11-17", 120, 6000), // semana 11-16: sin desnivel, no es la primera actividad de la medida
      hike("2026-11-10", 120, 6000, 0), // desnivel 0: tampoco
    ];
    // Semanas 11-23 (600) y 11-30 (0) → 300
    expect(sportWeekComparison(logs, "hiking", "elevation", MON, TODAY)).toEqual({ current: 1100, avgPrev4: 300, weeksCounted: 2 });
  });

  it("desnivel sin ningún registro con desnivel: 0 y sin promedio", () => {
    const logs = [hike(MON, 120, 6000), hike("2026-12-01", 120, 6000)];
    expect(sportWeekComparison(logs, "hiking", "elevation", MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("natación en metros no cambia: sigue usando la validez del ritmo de natación", () => {
    const logs = [
      swim(MON, 1500, 40),
      swim(TODAY, 2000, 50),
      swim("2026-12-10", 1000, 25), // futuro
      swim("2026-12-08", undefined, 45), // sin distancia
      swim("2026-12-08", 10000, 5), // más rápido que el récord mundial: 0
      swim("2026-12-08", 1000, Number.NaN), // duración inválida
      tennis(MON, 60), // otro deporte
      swim("2026-12-01", 1000, 25), // semana 11-30: 1000
      swim("2026-12-06", 800, 20), // semana 11-30, domingo: no entra
      swim("2026-11-18", 1200, 30), // semana 11-16: 1200
      swim("2026-11-09", 600, 15), // semana 11-09: 600 (primera natación)
    ];
    // (1000 + 0 + 1200 + 600) / 4 = 700
    expect(sportWeekComparison(logs, "swimming", "meters", MON, TODAY)).toEqual({ current: 3500, avgPrev4: 700, weeksCounted: 4 });
  });

  it("natación en metros no aplica el tope de distancia de distancePlausible (criterio previo: solo swimPace)", () => {
    // 60000 m en 600 min = 100 m/min: ritmo válido aunque supere MAX_SWIM_DISTANCE_M.
    const logs = [swim(MON, 60000, 600)];
    expect(sportWeekComparison(logs, "swimming", "meters", MON, TODAY)).toEqual({ current: 60000, avgPrev4: null, weeksCounted: 0 });
  });
});

describe("runPerformance — mismo criterio de distancia que runMeters", () => {
  it("una salida de más de 100 km no cuenta (ni km ni ritmo), aunque la velocidad sea creíble", () => {
    const logs: SessionLog[] = [
      { date: "2026-12-08", sportId: "running", durationMin: 600, distanceM: 120000, source: "tap" },
      { date: "2026-12-09", sportId: "running", durationMin: 25, distanceM: 5000, source: "tap" },
    ];
    const r = runPerformance(logs, "2026-12-07", "2026-12-09");
    expect(r.weekMeters).toBe(5000);
    expect(r.recentSecPerKm).toBe(300);
    expect(r.recentCount).toBe(1);
    expect(sportWeekComparison(logs, "running", "meters", "2026-12-07", "2026-12-09").current).toBe(5000);
  });
});

describe("hikePerformance — desnivel 0 anotado", () => {
  it("una ruta plana con 0 m anotados no cuenta como salida sin desnivel", () => {
    const logs: SessionLog[] = [{ date: "2026-12-08", sportId: "hiking", durationMin: 90, distanceM: 6000, elevationGainM: 0, source: "tap" }];
    const h = hikePerformance(logs, "2026-12-07", "2026-12-09");
    expect(h).toMatchObject({ weekElevationM: 0, weekSessions: 1, weekWithoutElevation: 0 });
  });
});
