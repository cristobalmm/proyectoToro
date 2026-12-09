import { describe, expect, it } from "vitest";
import { addDays, weekStartOf } from "./dates";
import { consistencyBase, consistencyStreak, isValidLog, liveConsistency, weekConsistency } from "./metrics";
import { dominantSportInRange, personalRecords, progressSummary, weeklyProgress } from "./progress";
import type { WeekProgress } from "./progress";
import type { SessionLog } from "./types";

const log = (date: string, sportId: string, durationMin: number): SessionLog => ({ date, sportId, durationMin, source: "tap" });
const TODAY = "2026-12-04"; // viernes; semana actual parte el 30-nov

/** Semana sintética para progressSummary (ADR 0017: se mide en días activos, no en minutos). */
const wk = (activeDays: number, opts: Partial<WeekProgress> = {}): WeekProgress => ({
  weekStart: "",
  activeDays,
  minutes: activeDays * 60,
  target: 3,
  met: activeDays >= 3,
  inProgress: false,
  beforeStart: false,
  ...opts,
});

describe("weeklyProgress (días activos vs. días meta)", () => {
  const logs = [
    log("2026-11-16", "swimming", 100),
    log("2026-11-18", "tennis", 60),
    log("2026-11-20", "tennis", 30), // semana 16-nov: 3 días, 190 min → cumplida con meta 3
    log("2026-11-24", "swimming", 45), // semana 23-nov: 1 día, 45 min
    log("2026-12-01", "tennis", 60), // semana actual: 1 día, 60 min
    log("2026-12-08", "tennis", 120), // futuro: se ignora
  ];

  it("entrega N semanas, de la más antigua a la actual, con días activos, minutos, meta y cumplimiento", () => {
    const w = weeklyProgress(logs, TODAY, 3, 3);
    expect(w.map((x) => x.weekStart)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(w.map((x) => x.activeDays)).toEqual([3, 1, 1]);
    expect(w.map((x) => x.minutes)).toEqual([190, 45, 60]);
    expect(w.map((x) => x.target)).toEqual([3, 3, 3]);
    expect(w.map((x) => x.met)).toEqual([true, false, false]);
    expect(w.map((x) => x.inProgress)).toEqual([false, false, true]);
  });

  it("dos sesiones el mismo día cuentan como un solo día activo, pero suman minutos", () => {
    const w = weeklyProgress(
      [log("2026-11-30", "swimming", 40), log("2026-11-30", "tennis", 60), log("2026-12-02", "tennis", 30)],
      TODAY,
      2,
      1,
    );
    expect(w[0]).toMatchObject({ activeDays: 2, minutes: 130, met: true });
  });

  it("muchos minutos en pocos días no cumplen la meta de días", () => {
    const w = weeklyProgress([log("2026-11-30", "swimming", 300), log("2026-11-30", "tennis", 200)], TODAY, 2, 1);
    expect(w[0]).toMatchObject({ activeDays: 1, minutes: 500, met: false });
  });

  it("se cumple justo al llegar a los días meta (≥)", () => {
    const w = weeklyProgress([log("2026-11-30", "tennis", 20), log("2026-12-01", "tennis", 20)], TODAY, 2, 1);
    expect(w[0]!.met).toBe(true);
  });

  it("ignora registros inválidos (0 min, negativos, más de 600 min, NaN) para días y minutos", () => {
    const w = weeklyProgress(
      [
        log("2026-11-30", "swimming", 0),
        log("2026-12-01", "tennis", 900),
        log("2026-12-02", "tennis", -30),
        log("2026-12-03", "tennis", Number.NaN),
        log("2026-12-04", "swimming", 45),
      ],
      TODAY,
      2,
      1,
    );
    expect(w[0]).toMatchObject({ activeDays: 1, minutes: 45, met: false });
  });

  it("acepta una sesión de exactamente 600 min (límite válido)", () => {
    const w = weeklyProgress([log("2026-12-01", "tennis", 600), log("2026-12-02", "tennis", 601)], TODAY, 1, 1);
    expect(w[0]).toMatchObject({ activeDays: 1, minutes: 600 });
  });

  it("ignora registros futuros (después de hoy) aunque sean de la semana en curso", () => {
    const w = weeklyProgress([log("2026-12-03", "tennis", 30), log("2026-12-05", "tennis", 30), log("2026-12-06", "swimming", 30)], TODAY, 2, 1);
    expect(w[0]).toMatchObject({ activeDays: 1, minutes: 30, met: false });
  });

  it("semanas sin registros tienen 0 días y 0 minutos", () => {
    const w = weeklyProgress([], TODAY, 3, 2);
    expect(w.map((x) => x.activeDays)).toEqual([0, 0]);
    expect(w.map((x) => x.minutes)).toEqual([0, 0]);
    expect(w.map((x) => x.met)).toEqual([false, false]);
  });

  it("con la semana entera activa (7/7) se cumple una meta de 7 días", () => {
    const week = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
    const w = weeklyProgress(week.map((d) => log(d, "swimming", 30)), TODAY, 7, 2);
    expect(w[0]).toMatchObject({ weekStart: "2026-11-23", activeDays: 7, minutes: 210, met: true });
  });

  describe("meta de días inválida: nunca se cumple", () => {
    const many = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((d) => log(d, "tennis", 30));

    it("meta 0 no se da por cumplida aunque haya 0 días activos", () => {
      const w = weeklyProgress([], TODAY, 0, 2);
      expect(w.map((x) => x.met)).toEqual([false, false]);
      expect(w[0]!.target).toBe(0);
    });
    it("meta 0 no se cumple aunque haya actividad", () => {
      expect(weeklyProgress(many, TODAY, 0, 1)[0]!.met).toBe(false);
    });
    it("meta 8 (más días que la semana) nunca se cumple", () => {
      const w = weeklyProgress(many, TODAY, 8, 1);
      expect(w[0]).toMatchObject({ activeDays: 5, target: 8, met: false });
    });
    it("meta no entera (2.5) nunca se cumple aunque se superen los días", () => {
      const w = weeklyProgress(many, TODAY, 2.5, 1);
      expect(w[0]).toMatchObject({ activeDays: 5, target: 2.5, met: false });
    });
    it("meta negativa nunca se cumple", () => {
      expect(weeklyProgress(many, TODAY, -1, 1)[0]!.met).toBe(false);
    });
  });
});

describe("Hoy y Progreso cuentan igual (Constancia)", () => {
  // Inválidos, futuros, dos sesiones el mismo día y semanas sin nada.
  const logs = [
    log("2026-11-02", "swimming", 30),
    log("2026-11-04", "tennis", 60),
    log("2026-11-10", "swimming", 0), // inválido
    log("2026-11-16", "swimming", 30),
    log("2026-11-16", "tennis", 60), // mismo día
    log("2026-11-19", "tennis", 900), // inválido
    log("2026-11-20", "swimming", 40),
    log("2026-11-24", "swimming", 30),
    log("2026-11-26", "tennis", 45),
    log("2026-12-01", "swimming", 30),
    log("2026-12-04", "tennis", 60), // hoy
    log("2026-12-05", "swimming", 30), // futuro
  ];

  it.each([1, 2, 3])("con meta %i, cada semana coincide con weekConsistency (días y si se cumplió)", (t) => {
    for (const w of weeklyProgress(logs, TODAY, t, 6)) {
      const end = w.inProgress ? TODAY : addDays(w.weekStart, 6);
      const c = weekConsistency(logs, w.weekStart, end, t);
      expect({ activeDays: w.activeDays, met: w.met }).toEqual({ activeDays: c.activeDays, met: c.met });
    }
  });

  it.each([1, 2, 3])("con meta %i, la racha de Progreso es la de la lámina de Constancia", (t) => {
    const base = consistencyBase(logs, weekStartOf(TODAY), TODAY, t);
    const todayActive = logs.some((l) => l.date === TODAY && isValidLog(l));
    const live = liveConsistency({ ...base, futureDays: 0 }, { todayActive, todayPending: false });
    expect(consistencyStreak(logs, TODAY, t)).toBe(live.streak);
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
  it("ignora registros inválidos en la sesión más larga, la mejor semana y el total", () => {
    const r = personalRecords([
      log("2026-11-16", "swimming", 40),
      log("2026-11-17", "swimming", 900), // inválido: no es la sesión más larga
      log("2026-11-24", "tennis", 60),
      log("2026-11-25", "tennis", 0), // inválido
      log("2026-11-26", "tennis", Number.NaN), // inválido
      log("2026-11-27", "tennis", -20), // inválido
    ]);
    expect(r.longestBySport).toEqual([
      { sportId: "tennis", durationMin: 60, date: "2026-11-24" },
      { sportId: "swimming", durationMin: 40, date: "2026-11-16" },
    ]);
    expect(r.bestWeek).toEqual({ weekStart: "2026-11-23", minutes: 60 });
    expect(r.totalMinutes).toBe(100);
  });
  it("un deporte con solo registros inválidos no aparece en las marcas", () => {
    const r = personalRecords([log("2026-11-16", "swimming", 40), log("2026-11-17", "tennis", 700)]);
    expect(r.longestBySport.map((x) => x.sportId)).toEqual(["swimming"]);
  });
  it("solo registros inválidos equivale a no tener marcas", () => {
    expect(personalRecords([log("2026-11-16", "swimming", 0), log("2026-11-17", "tennis", 900)])).toEqual({
      longestBySport: [],
      bestWeek: null,
      totalMinutes: 0,
    });
  });
});

describe("progressSummary (por días activos)", () => {
  it("cuenta semanas terminadas y cumplidas, ignorando la semana en curso", () => {
    const s = progressSummary([wk(2, { minutes: 100 }), wk(3, { minutes: 160 }), wk(1, { minutes: 80 }), wk(5, { minutes: 300, inProgress: true })]);
    expect(s.completedWeeks).toBe(3);
    expect(s.metCount).toBe(1);
    expect(s.avgDays).toBe(2);
    expect(s.avgMinutes).toBe(113); // (100 + 160 + 80) / 3 = 113.33 → 113
  });

  it("promedio de días redondeado a 1 decimal", () => {
    expect(progressSummary([wk(1), wk(2), wk(2)]).avgDays).toBe(1.7); // 5/3 = 1.666…
    expect(progressSummary([wk(1), wk(1), wk(2)]).avgDays).toBe(1.3); // 4/3 = 1.333…
    expect(progressSummary([wk(2), wk(3)]).avgDays).toBe(2.5);
  });

  it("promedio de minutos redondeado a entero", () => {
    expect(progressSummary([wk(1, { minutes: 45 }), wk(1, { minutes: 50 })]).avgMinutes).toBe(48); // 47.5 → 48
  });

  it("tendencia por días: mismos minutos pero más días → al alza", () => {
    const s = progressSummary([
      wk(1, { minutes: 120 }),
      wk(1, { minutes: 120 }),
      wk(3, { minutes: 120 }),
      wk(3, { minutes: 120 }),
      wk(0, { minutes: 0, inProgress: true }),
    ]);
    expect(s.trend).toBe("up");
  });

  it("tendencia por días: más minutos pero menos días → a la baja", () => {
    const s = progressSummary([wk(4, { minutes: 100 }), wk(4, { minutes: 100 }), wk(2, { minutes: 400 }), wk(2, { minutes: 400 })]);
    expect(s.trend).toBe("down");
  });

  it("tendencia por días: mismos días con distintos minutos → estable", () => {
    const s = progressSummary([wk(3, { minutes: 60 }), wk(3, { minutes: 60 }), wk(3, { minutes: 300 }), wk(3, { minutes: 300 })]);
    expect(s.trend).toBe("flat");
  });

  it("tendencia: dentro de ±10% es estable", () => {
    // Valores claramente dentro del ±10% (sin depender del redondeo justo en el borde).
    // antes 5 días promedio, reciente 5,25 (+5%) → estable
    expect(progressSummary([wk(5), wk(5), wk(5), wk(5), wk(5), wk(5), wk(5), wk(6)]).trend).toBe("flat");
    // antes 5, reciente 4,75 (−5%) → estable
    expect(progressSummary([wk(5), wk(5), wk(5), wk(5), wk(5), wk(5), wk(5), wk(4)]).trend).toBe("flat");
  });

  it("tendencia: si la mitad anterior tiene 0 días, al alza si la reciente tiene actividad; si no, estable", () => {
    // [1 | 0,0 | 2,2]: se descarta la sobrante → 0,0 vs 2,2
    expect(progressSummary([wk(1), wk(0), wk(0), wk(2), wk(2)]).trend).toBe("up");
    // [1 | 0,0 | 0,0] → 0 vs 0
    expect(progressSummary([wk(1), wk(0), wk(0), wk(0), wk(0)]).trend).toBe("flat");
  });

  it("tendencia con número impar de semanas compara mitades del mismo tamaño", () => {
    // [1 | 1,1 | 2,2]: se descarta la más antigua sobrante → 1,1 vs 2,2 → al alza
    expect(progressSummary([wk(1), wk(1), wk(1), wk(2), wk(2)]).trend).toBe("up");
    // [5 | 1,1 | 1,1]: si la sobrante entrara al promedio daría "down"; al descartarla, estable
    expect(progressSummary([wk(5), wk(1), wk(1), wk(1), wk(1)]).trend).toBe("flat");
  });

  it("sin suficientes semanas terminadas (menos de 4) no hay tendencia", () => {
    expect(progressSummary([wk(2), wk(0, { inProgress: true })]).trend).toBeNull();
    expect(progressSummary([wk(1), wk(2), wk(3), wk(4, { inProgress: true })]).trend).toBeNull();
  });

  it("semanas iniciales sin días activos no cuentan (antes de empezar a usar la app)", () => {
    const s = progressSummary([wk(0), wk(0), wk(2), wk(3), wk(0, { inProgress: true })]);
    expect(s.completedWeeks).toBe(2);
    expect(s.avgDays).toBe(2.5);
  });

  it("semanas sin días activos después de empezar sí cuentan (adherencia 0%)", () => {
    const s = progressSummary([wk(2), wk(0), wk(0), wk(0, { inProgress: true })]);
    expect(s.completedWeeks).toBe(3);
    expect(s.metCount).toBe(0);
    expect(s.avgDays).toBe(0.7); // 2/3 = 0.666…
  });

  it("todas las semanas cumplidas (adherencia 100%)", () => {
    const s = progressSummary([wk(3), wk(4), wk(3), wk(4), wk(1, { inProgress: true })]);
    expect(s.completedWeeks).toBe(4);
    expect(s.metCount).toBe(4);
  });

  it("sin semanas: todo en cero, sin tendencia ni historial", () => {
    expect(progressSummary([])).toEqual({ completedWeeks: 0, metCount: 0, avgDays: 0, avgMinutes: 0, trend: null, hasHistory: false });
  });

  it("hasHistory por defecto: verdadero si alguna semana tiene días activos (incluida la en curso)", () => {
    expect(progressSummary([wk(0), wk(0, { inProgress: true })]).hasHistory).toBe(false);
    expect(progressSummary([wk(0), wk(1, { inProgress: true })]).hasHistory).toBe(true);
    expect(progressSummary([wk(2), wk(0, { inProgress: true })]).hasHistory).toBe(true);
  });

  it("usuario que vuelve: sin semanas activas en la ventana pero con historial", () => {
    const s = progressSummary([wk(0), wk(0), wk(0, { inProgress: true })], true);
    expect(s.completedWeeks).toBe(0);
    expect(s.avgDays).toBe(0);
    expect(s.hasHistory).toBe(true);
  });
});

describe("progreso — casos borde", () => {
  it("hoy domingo: la semana en curso parte el lunes anterior e incluye hoy", () => {
    const w = weeklyProgress([log("2026-12-06", "swimming", 30), log("2026-12-07", "swimming", 99)], "2026-12-06", 3, 1);
    expect(w[0]).toMatchObject({ weekStart: "2026-11-30", activeDays: 1, minutes: 30, inProgress: true });
  });

  it("cruza el cambio de año: días de diciembre y enero cuentan en la misma semana", () => {
    const w = weeklyProgress(
      [
        log("2026-12-27", "swimming", 40), // domingo: semana anterior
        log("2026-12-30", "tennis", 60),
        log("2026-12-31", "tennis", 30),
        log("2026-12-31", "swimming", 30), // mismo día: no suma un día
        log("2027-01-01", "swimming", 45),
        log("2027-01-02", "tennis", 60), // futuro
      ],
      "2027-01-01",
      3,
      2,
    );
    expect(w.map((x) => x.weekStart)).toEqual(["2026-12-21", "2026-12-28"]);
    expect(w.map((x) => x.activeDays)).toEqual([1, 3]);
    expect(w.map((x) => x.minutes)).toEqual([40, 165]);
    expect(w.map((x) => x.met)).toEqual([false, true]);
  });

  it("marca las semanas anteriores a la primera actividad como 'antes de empezar' (fecha entregada)", () => {
    const w = weeklyProgress([log("2026-11-24", "swimming", 45)], TODAY, 3, 4, "2026-11-24");
    expect(w.map((x) => x.beforeStart)).toEqual([true, true, false, false]);
  });

  it("sin fecha de primera actividad, usa el primer registro entregado", () => {
    const w = weeklyProgress([log("2026-12-01", "tennis", 30), log("2026-11-24", "swimming", 45)], TODAY, 3, 4);
    expect(w.map((x) => x.beforeStart)).toEqual([true, true, false, false]);
  });

  it("la primera actividad entregada manda aunque los registros de la ventana sean posteriores", () => {
    const w = weeklyProgress([log("2026-12-01", "tennis", 30)], TODAY, 3, 3, "2026-10-01");
    expect(w.map((x) => x.beforeStart)).toEqual([false, false, false]);
  });

  it("sin ningún registro, todas las semanas salvo la actual son 'antes de empezar'", () => {
    const w = weeklyProgress([], TODAY, 3, 3);
    expect(w.map((x) => x.beforeStart)).toEqual([true, true, false]);
    expect(w.map((x) => x.inProgress)).toEqual([false, false, true]);
  });

  it("weeks por defecto es 8", () => {
    expect(weeklyProgress([], TODAY, 3)).toHaveLength(8);
  });
});

describe("dominantSportInRange", () => {
  it("elige el deporte con más minutos en un rango de fechas; en empate, el más reciente", () => {
    const logs = [log("2026-11-02", "tennis", 60), log("2026-11-20", "swimming", 60), log("2026-12-20", "swimming", 500)];
    expect(dominantSportInRange(logs, "2026-11-01", "2026-11-30")).toBe("swimming");
    expect(dominantSportInRange([], "2026-11-01", "2026-11-30")).toBeNull();
  });
});

describe("dominantSportInRange — registros inválidos", () => {
  it("un registro inválido (900 min) no decide el deporte", () => {
    const logs = [log("2026-12-01", "swimming", 40), log("2026-12-02", "tennis", 900)];
    expect(dominantSportInRange(logs, "2026-11-30", TODAY)).toBe("swimming");
  });
});
