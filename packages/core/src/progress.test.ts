import { describe, expect, it } from "vitest";
import { dominantSportInRange, goalStreak, personalRecords, progressSummary, weeklyProgress } from "./progress";
import type { SessionLog } from "./types";

const log = (date: string, sportId: string, durationMin: number): SessionLog => ({ date, sportId, durationMin, source: "tap" });
const TODAY = "2026-12-04"; // viernes; semana actual parte el 30-nov

describe("weeklyProgress", () => {
  const logs = [
    log("2026-11-16", "swimming", 100),
    log("2026-11-18", "tennis", 60), // semana 16-nov: 160 → cumplida
    log("2026-11-24", "swimming", 45), // semana 23-nov: 45
    log("2026-12-01", "tennis", 60), // semana actual: 60
    log("2026-12-08", "tennis", 999), // futuro: se ignora
  ];

  it("entrega N semanas, de la más antigua a la actual, con minutos y si se cumplió la meta", () => {
    const w = weeklyProgress(logs, TODAY, 150, 3);
    expect(w.map((x) => x.weekStart)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(w.map((x) => x.minutes)).toEqual([160, 45, 60]);
    expect(w.map((x) => x.met)).toEqual([true, false, false]);
    expect(w.map((x) => x.inProgress)).toEqual([false, false, true]);
  });

  it("usa la meta de cada semana si se entrega (ej. la meta del plan de esa semana)", () => {
    const w = weeklyProgress(logs, TODAY, { "2026-11-23": 40 }, 3, 150);
    expect(w[1]!.goal).toBe(40);
    expect(w[1]!.met).toBe(true);
    expect(w[0]!.goal).toBe(150);
  });

  it("semanas sin registros tienen 0 minutos", () => {
    expect(weeklyProgress([], TODAY, 150, 2).map((x) => x.minutes)).toEqual([0, 0]);
  });
});

describe("goalStreak", () => {
  const w = (met: boolean, inProgress = false) => ({ weekStart: "", minutes: 0, goal: 150, met, inProgress, beforeStart: false });

  it("cuenta semanas cumplidas seguidas hacia atrás desde la última terminada", () => {
    expect(goalStreak([w(true), w(false), w(true), w(true), w(false, true)])).toBe(2);
  });
  it("la semana en curso suma solo si ya se cumplió (no rompe la racha si va en camino)", () => {
    expect(goalStreak([w(true), w(true), w(true, true)])).toBe(3);
    expect(goalStreak([w(true), w(true), w(false, true)])).toBe(2);
  });
  it("sin semanas cumplidas, 0", () => {
    expect(goalStreak([w(false), w(false, true)])).toBe(0);
  });
});

describe("personalRecords", () => {
  it("sesión más larga por deporte, mejor semana y total", () => {
    const r = personalRecords([
      log("2026-11-16", "swimming", 40),
      log("2026-11-18", "swimming", 55),
      log("2026-11-19", "tennis", 90),
      log("2026-11-24", "tennis", 60),
    ]);
    expect(r.longestBySport).toEqual([
      { sportId: "tennis", durationMin: 90, date: "2026-11-19" },
      { sportId: "swimming", durationMin: 55, date: "2026-11-18" },
    ]);
    expect(r.bestWeek).toEqual({ weekStart: "2026-11-16", minutes: 185 });
    expect(r.totalMinutes).toBe(245);
  });
  it("sin registros no hay marcas", () => {
    expect(personalRecords([])).toEqual({ longestBySport: [], bestWeek: null, totalMinutes: 0 });
  });
});

describe("progressSummary", () => {
  const wk = (minutes: number, met = minutes >= 150, inProgress = false) => ({ weekStart: "", minutes, goal: 150, met, inProgress, beforeStart: false });

  it("cuenta semanas terminadas y cumplidas, ignorando la semana en curso", () => {
    const s = progressSummary([wk(100), wk(160), wk(80), wk(200, true, true)]);
    expect(s.completedWeeks).toBe(3);
    expect(s.metCount).toBe(1);
    expect(s.avgMinutes).toBe(113);
  });
  it("tendencia: compara la mitad reciente con la anterior (±10% es estable)", () => {
    expect(progressSummary([wk(60), wk(60), wk(120), wk(120), wk(0, false, true)]).trend).toBe("up");
    expect(progressSummary([wk(120), wk(120), wk(60), wk(60)]).trend).toBe("down");
    expect(progressSummary([wk(100), wk(100), wk(105), wk(100)]).trend).toBe("flat");
  });
  it("sin suficientes semanas terminadas no hay tendencia", () => {
    expect(progressSummary([wk(100), wk(0, false, true)]).trend).toBeNull();
  });
  it("semanas iniciales sin ningún registro no cuentan (antes de empezar a usar la app)", () => {
    const s = progressSummary([wk(0), wk(0), wk(90), wk(160), wk(0, false, true)]);
    expect(s.completedWeeks).toBe(2);
  });
});

describe("progreso — casos borde de la revisión", () => {
  const wk = (minutes: number, met = minutes >= 150, inProgress = false) => ({ weekStart: "", minutes, goal: 150, met, inProgress, beforeStart: false });

  it("hoy domingo: la semana en curso parte el lunes anterior e incluye hoy", () => {
    const w = weeklyProgress([log("2026-12-06", "swimming", 30), log("2026-12-07", "swimming", 99)], "2026-12-06", 150, 1);
    expect(w[0]).toMatchObject({ weekStart: "2026-11-30", minutes: 30, inProgress: true });
  });

  it("cruza el cambio de año", () => {
    const w = weeklyProgress([log("2026-12-30", "tennis", 60)], "2027-01-01", 150, 1);
    expect(w[0]).toMatchObject({ weekStart: "2026-12-28", minutes: 60 });
  });

  it("marca las semanas anteriores a la primera actividad como 'antes de empezar'", () => {
    const w = weeklyProgress([log("2026-11-24", "swimming", 45)], TODAY, 150, 4, 150, "2026-11-24");
    expect(w.map((x) => x.beforeStart)).toEqual([true, true, false, false]);
  });

  it("tendencia con número impar de semanas compara mitades del mismo tamaño", () => {
    // [100 | 100,100 | 120,120]: se descarta la más antigua sobrante → 100,100 vs 120,120 → al alza
    expect(progressSummary([wk(100), wk(100), wk(100), wk(120), wk(120)]).trend).toBe("up");
    // antes daba "up" con promedios desiguales; ahora 3 vs 3 de igual tamaño
    expect(progressSummary([wk(100), wk(100), wk(100), wk(100), wk(100), wk(100), wk(100)]).trend).toBe("flat");
  });

  it("usuario que vuelve: sin semanas activas en la ventana pero con historial", () => {
    const s = progressSummary([wk(0), wk(0), wk(0, false, true)], true);
    expect(s.completedWeeks).toBe(0);
    expect(s.hasHistory).toBe(true);
  });
});

describe("dominantSportInRange", () => {
  it("elige el deporte con más minutos en un rango de fechas; en empate, el más reciente", () => {
    const logs = [log("2026-11-02", "tennis", 60), log("2026-11-20", "swimming", 60), log("2026-12-20", "swimming", 500)];
    expect(dominantSportInRange(logs, "2026-11-01", "2026-11-30")).toBe("swimming");
    expect(dominantSportInRange([], "2026-11-01", "2026-11-30")).toBeNull();
  });
});
