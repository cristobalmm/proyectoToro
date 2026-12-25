import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENTS,
  achievements,
  achievementsOfLog,
  type Achievements,
  type EarnedMilestone,
  type Milestone,
  type NextMilestone,
  type PersonalRecord,
} from "./achievements";
import * as core from "./index";
import { addDays } from "./dates";
import { consistencyStreak } from "./metrics";
import { bestWeights, type GymRow } from "./gym";
import type { ISODate, SessionLog } from "./types";

// "Hoy" de referencia: jueves 2026-12-10. La semana en curso parte el lunes 2026-12-07.
const TODAY = "2026-12-10";
const MON = "2026-12-07";
/** Lunes de la semana `k` semanas antes de la actual (0 = la actual). */
const week = (k: number): ISODate => addDays(MON, -7 * k);
/** Día `d` (0 = lunes … 6 = domingo) de la semana `k` semanas antes. */
const day = (k: number, d: number): ISODate => addDays(week(k), d);

const log = (date: ISODate, sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
  ...extra,
});
const tennis = (date: ISODate, durationMin = 30, extra: Partial<SessionLog> = {}) => log(date, "tennis", durationMin, extra);
const swim = (date: ISODate, distanceM: number | undefined, durationMin: number, extra: Partial<SessionLog> = {}) =>
  log(date, "swimming", durationMin, { distanceM, ...extra });
const run = (date: ISODate, distanceM: number | undefined, durationMin: number, extra: Partial<SessionLog> = {}) =>
  log(date, "running", durationMin, { distanceM, ...extra });
const hike = (date: ISODate, durationMin: number, extra: Partial<SessionLog> = {}) => log(date, "hiking", durationMin, extra);

type Input = Parameters<typeof achievements>[0];
const calc = (logs: SessionLog[], extra: Partial<Input> = {}): Achievements =>
  achievements({ logs, today: TODAY, targetDays: 1, ...extra });

const kindsOf = (a: Achievements) => a.earned.map((e) => e.milestone);
const streakEarned = (a: Achievements) => a.earned.filter((e) => e.milestone.kind === "streak");
const nextOf = (a: Achievements, pred: (m: Milestone) => boolean) => a.next.find((n) => pred(n.milestone));
const nextStreak = (a: Achievements) => nextOf(a, (m) => m.kind === "streak");
const nextHours = (a: Achievements) => nextOf(a, (m) => m.kind === "hours");
const familyOf = (m: Milestone) => (m.kind === "distance" ? m.sportId : m.kind === "sessions" ? m.sport : m.kind);

describe("contrato del módulo", () => {
  it("se exporta también desde el índice del paquete", () => {
    expect(typeof (core as Record<string, unknown>).achievements).toBe("function");
    expect((core as Record<string, unknown>).ACHIEVEMENTS).toBe(ACHIEVEMENTS);
  });

  it("los umbrales de los hitos son los acordados", () => {
    expect(ACHIEVEMENTS).toEqual({
      STREAK_WEEKS: [2, 4, 8, 12, 26, 52],
      TOTAL_HOURS: [10, 25, 50, 100, 250, 500, 1000],
      SWIM_KM: [5, 10, 25, 50, 100, 250],
      RUN_KM: [10, 50, 100, 250, 500, 1000],
      HIKE_ELEVATION_M: [1000, 5000, 10000, 25000, 50000],
      SPORT_SESSIONS: [5, 10, 25, 50, 100, 200],
      SWIM_RECORD_MIN_M: 1000,
      RUN_RECORD_MIN_M: 3000,
    });
  });
});

describe("historial vacío", () => {
  it("no hay logros ni récords, la racha es 0 y se ofrecen los primeros hitos de constancia y horas", () => {
    const a = calc([], { targetDays: 3 });
    expect(a).toEqual<Achievements>({
      earned: [],
      next: [
        { milestone: { kind: "streak", weeks: 2 }, current: 0, target: 2, remaining: 2 },
        { milestone: { kind: "hours", hours: 10 }, current: 0, target: 10, remaining: 10 },
      ],
      records: [],
      currentStreak: 0,
    });
  });

  it("sin datos de distancia ni desnivel no se ofrecen hitos de natación, trote ni trekking", () => {
    const a = calc([tennis(day(1, 0)), swim(day(1, 1), undefined, 40), hike(day(1, 2), 120)]);
    expect(a.next.map((n) => familyOf(n.milestone))).toEqual(["streak", "hours", "tennis"]);
  });
});

describe("racha de semanas cumplidas", () => {
  it("gana el hito de 2 semanas el día en que la segunda semana pasó a cumplida, con el id de ese registro", () => {
    const logs = [
      tennis(day(1, 4), 30, { id: "f" }), // viernes: la semana ya estaba cumplida
      tennis(day(2, 1), 30, { id: "b1" }),
      tennis(day(1, 0), 30, { id: "m1" }),
      tennis(day(1, 0), 30, { id: "m2" }), // mismo lunes: no suma un segundo día
      tennis(day(2, 0), 30, { id: "a1" }),
      tennis(day(1, 2), 30, { id: "w" }), // miércoles: segundo día activo → cumplida
    ];
    const a = calc(logs, { targetDays: 2 });
    expect(streakEarned(a)).toEqual<EarnedMilestone[]>([
      { milestone: { kind: "streak", weeks: 2 }, date: day(1, 2), logId: "w" },
    ]);
    expect(a.currentStreak).toBe(2);
  });

  it("sin id en el registro, el logro no trae logId", () => {
    const a = calc([tennis(day(2, 0)), tennis(day(1, 0))]);
    expect(streakEarned(a)).toEqual<EarnedMilestone[]>([{ milestone: { kind: "streak", weeks: 2 }, date: day(1, 0) }]);
    expect(streakEarned(a)[0]!.logId).toBeUndefined();
  });

  it("la semana en curso aún sin cumplir no rompe la racha ni suma", () => {
    const logs = [tennis(day(2, 0)), tennis(day(2, 1)), tennis(day(1, 0)), tennis(day(1, 1)), tennis(day(0, 0))];
    const a = calc(logs, { targetDays: 2 });
    expect(a.currentStreak).toBe(2);
    expect(streakEarned(a)).toEqual([{ milestone: { kind: "streak", weeks: 2 }, date: day(1, 1) }]);
    expect(nextStreak(a)).toEqual<NextMilestone>({ milestone: { kind: "streak", weeks: 4 }, current: 2, target: 4, remaining: 2 });
  });

  it("la semana en curso ya cumplida cuenta, y el logro queda fechado en el día en que se cumplió", () => {
    const logs = [
      tennis(day(1, 0)),
      tennis(day(1, 1)),
      tennis(day(0, 0), 30, { id: "c1" }),
      tennis(day(0, 2), 30, { id: "c2" }),
    ];
    const a = calc(logs, { targetDays: 2 });
    expect(a.currentStreak).toBe(2);
    expect(streakEarned(a)).toEqual([{ milestone: { kind: "streak", weeks: 2 }, date: day(0, 2), logId: "c2" }]);
  });

  it("una semana sin registros rompe la racha y un hito ya ganado no se gana de nuevo", () => {
    const logs = [tennis(day(4, 0)), tennis(day(3, 0)), /* semana 2 vacía */ tennis(day(1, 0)), tennis(day(0, 0))];
    const a = calc(logs);
    expect(a.currentStreak).toBe(2);
    expect(streakEarned(a)).toEqual([{ milestone: { kind: "streak", weeks: 2 }, date: day(3, 0) }]);
    expect(nextStreak(a)).toEqual({ milestone: { kind: "streak", weeks: 4 }, current: 2, target: 4, remaining: 2 });
  });

  it("el siguiente hito es el menor no ganado sobre la racha actual: con mejor racha de 8 y hoy 1, se ofrece 12", () => {
    const logs = [
      ...[11, 10, 9, 8, 7, 6, 5, 4].map((k) => tennis(day(k, 0))), // 8 semanas seguidas
      // semanas 3, 2 y 1 vacías
      tennis(day(0, 0)),
    ];
    const a = calc(logs);
    expect(a.currentStreak).toBe(1);
    expect(streakEarned(a)).toEqual([
      { milestone: { kind: "streak", weeks: 2 }, date: day(10, 0) },
      { milestone: { kind: "streak", weeks: 4 }, date: day(8, 0) },
      { milestone: { kind: "streak", weeks: 8 }, date: day(4, 0) },
    ]);
    expect(nextStreak(a)).toEqual({ milestone: { kind: "streak", weeks: 12 }, current: 1, target: 12, remaining: 11 });
  });

  it("cada semana se mide con su propia meta (weekTargets): una meta rebajada la deja cumplida", () => {
    const logs = [tennis(day(2, 0)), tennis(day(2, 1)), tennis(day(2, 2)), tennis(day(1, 0))];
    const a = calc(logs, { targetDays: 3, weekTargets: { [week(1)]: 1 } });
    expect(a.currentStreak).toBe(2);
    expect(streakEarned(a)).toEqual([{ milestone: { kind: "streak", weeks: 2 }, date: day(1, 0) }]);
  });

  it("una meta subida para una semana la deja sin cumplir y corta la racha", () => {
    const logs = [tennis(day(2, 0)), tennis(day(1, 0)), tennis(day(0, 0))];
    const a = calc(logs, { targetDays: 1, weekTargets: { [week(1)]: 2 } });
    expect(a.currentStreak).toBe(1);
    expect(streakEarned(a)).toEqual([]);
  });

  it("currentStreak coincide con consistencyStreak con tope de 520 semanas, aunque pase de 52", () => {
    const logs = Array.from({ length: 60 }, (_, k) => tennis(day(k, 0)));
    const a = calc(logs);
    expect(a.currentStreak).toBe(60);
    expect(a.currentStreak).toBe(consistencyStreak(logs, TODAY, 1, 520));
  });

  it("con 52 semanas ganado ya no hay siguiente hito de racha", () => {
    const logs = Array.from({ length: 60 }, (_, k) => tennis(day(k, 0)));
    const a = calc(logs);
    expect(streakEarned(a).map((e) => e.milestone)).toEqual(ACHIEVEMENTS.STREAK_WEEKS.map((weeks) => ({ kind: "streak", weeks })));
    // La semana 59 atrás es la 1.ª; la 52.ª es la de hace 8 semanas.
    expect(streakEarned(a).at(-1)).toEqual({ milestone: { kind: "streak", weeks: 52 }, date: day(8, 0) });
    expect(nextStreak(a)).toBeUndefined();
    expect(a.next[0]!.milestone.kind).toBe("hours");
  });
});

describe("horas acumuladas", () => {
  it("el hito se gana en el registro que cruza el umbral (justo 10 h cuenta)", () => {
    const logs = [
      tennis(day(5, 0), 300, { id: "h1" }),
      tennis(day(5, 1), 240, { id: "h2" }),
      tennis(day(5, 2), 60, { id: "h3" }),
    ];
    const a = calc(logs, { targetDays: 3 });
    expect(a.earned).toEqual<EarnedMilestone[]>([{ milestone: { kind: "hours", hours: 10 }, date: day(5, 2), logId: "h3" }]);
    expect(nextHours(a)).toEqual({ milestone: { kind: "hours", hours: 25 }, current: 10, target: 25, remaining: 15 });
  });

  it("los registros se suman por fecha aunque lleguen desordenados", () => {
    const logs = [
      tennis(day(5, 2), 60, { id: "h3" }),
      tennis(day(5, 0), 300, { id: "h1" }),
      tennis(day(5, 1), 240, { id: "h2" }),
    ];
    expect(calc(logs).earned.find((e) => e.milestone.kind === "hours")).toEqual({
      milestone: { kind: "hours", hours: 10 },
      date: day(5, 2),
      logId: "h3",
    });
  });

  it("con dos registros el mismo día, cruza el umbral el que viene después en la entrada", () => {
    const a = tennis(day(5, 0), 300, { id: "a" });
    const b = tennis(day(5, 0), 300, { id: "b" });
    const hoursOf = (x: Achievements) => x.earned.find((e) => e.milestone.kind === "hours");
    expect(hoursOf(calc([a, b]))?.logId).toBe("b");
    expect(hoursOf(calc([b, a]))?.logId).toBe("a");
  });

  it("lo que falta se redondea hacia arriba: nunca dice que falta menos de lo que falta", () => {
    // 122 min = 2,033 h → faltan 7,967 h → 8,0
    const a = calc([tennis(day(1, 0), 122)]);
    expect(nextHours(a)).toEqual({ milestone: { kind: "hours", hours: 10 }, current: 2, target: 10, remaining: 8 });
  });

  it("si se borra el registro que cruzó el umbral, el logro desaparece (se calcula desde el historial)", () => {
    const logs = [tennis(day(5, 0), 300), tennis(day(5, 1), 240), tennis(day(5, 2), 60, { id: "h3" })];
    expect(calc(logs).earned.some((e) => e.milestone.kind === "hours")).toBe(true);
    const sinH3 = calc(logs.filter((l) => l.id !== "h3"));
    expect(sinH3.earned.some((e) => e.milestone.kind === "hours")).toBe(false);
    expect(nextHours(sinH3)).toEqual({ milestone: { kind: "hours", hours: 10 }, current: 9, target: 10, remaining: 1 });
  });
});

describe("distancia y desnivel acumulados", () => {
  it("natación: current trunca hacia abajo y remaining redondea hacia arriba, en km con 1 decimal", () => {
    // 1.260 m → 1,2 km (no 1,3); faltan 3,74 km → 3,8 (no 3,7)
    const a = calc([swim(day(3, 0), 1260, 30)]);
    expect(nextOf(a, (m) => m.kind === "distance" && m.sportId === "swimming")).toEqual<NextMilestone>({
      milestone: { kind: "distance", sportId: "swimming", km: 5 },
      current: 1.2,
      target: 5,
      remaining: 3.8,
    });
  });

  it("trote: el hito de 10 km se gana en la salida que completa 10 km justos", () => {
    const a = calc([run(day(4, 0), 6000, 36, { id: "r1" }), run(day(3, 0), 4000, 24, { id: "r2" })]);
    expect(a.earned.filter((e) => e.milestone.kind === "distance")).toEqual([
      { milestone: { kind: "distance", sportId: "running", km: 10 }, date: day(3, 0), logId: "r2" },
    ]);
    expect(nextOf(a, (m) => m.kind === "distance" && m.sportId === "running")).toEqual({
      milestone: { kind: "distance", sportId: "running", km: 50 },
      current: 10,
      target: 50,
      remaining: 40,
    });
  });

  it("una salida larga que cruza dos umbrales gana ambos hitos con la misma fecha y registro", () => {
    const a = calc([run(day(2, 5), 55000, 400, { id: "ultra" })]);
    expect(a.earned.filter((e) => e.milestone.kind === "distance")).toEqual([
      { milestone: { kind: "distance", sportId: "running", km: 10 }, date: day(2, 5), logId: "ultra" },
      { milestone: { kind: "distance", sportId: "running", km: 50 }, date: day(2, 5), logId: "ultra" },
    ]);
    expect(nextOf(a, (m) => m.kind === "distance" && m.sportId === "running")).toEqual({
      milestone: { kind: "distance", sportId: "running", km: 100 },
      current: 55,
      target: 100,
      remaining: 45,
    });
  });

  it("una caminata enorme cruza 10 h y dos hitos de desnivel el mismo día, ordenados por tipo y valor", () => {
    const a = calc([hike(day(2, 5), 600, { distanceM: 20000, elevationGainM: 6000, id: "big" })]);
    expect(a.earned).toEqual<EarnedMilestone[]>([
      { milestone: { kind: "hours", hours: 10 }, date: day(2, 5), logId: "big" },
      { milestone: { kind: "elevation", meters: 1000 }, date: day(2, 5), logId: "big" },
      { milestone: { kind: "elevation", meters: 5000 }, date: day(2, 5), logId: "big" },
    ]);
    expect(a.next).toEqual<NextMilestone[]>([
      { milestone: { kind: "streak", weeks: 2 }, current: 0, target: 2, remaining: 2 },
      { milestone: { kind: "hours", hours: 25 }, current: 10, target: 25, remaining: 15 },
      { milestone: { kind: "elevation", meters: 10000 }, current: 6000, target: 10000, remaining: 4000 },
    ]);
  });

  it("desnivel: current y remaining en metros enteros", () => {
    const a = calc([hike(day(3, 5), 180, { distanceM: 8000, elevationGainM: 350 }), hike(day(2, 5), 200, { distanceM: 9000, elevationGainM: 420 })]);
    expect(nextOf(a, (m) => m.kind === "elevation")).toEqual({
      milestone: { kind: "elevation", meters: 1000 },
      current: 770,
      target: 1000,
      remaining: 230,
    });
  });

  it("un trekking con desnivel 0 no habilita el hito de desnivel", () => {
    const a = calc([hike(day(1, 5), 120, { distanceM: 6000, elevationGainM: 0 })]);
    expect(nextOf(a, (m) => m.kind === "elevation")).toBeUndefined();
  });

  it("una distancia no creíble no suma ni habilita el hito (pero sus minutos sí cuentan)", () => {
    // 50 km en 30 min trotando: imposible
    const a = calc([run(day(1, 0), 50000, 30)]);
    expect(a.earned.filter((e) => e.milestone.kind === "distance")).toEqual([]);
    expect(nextOf(a, (m) => m.kind === "distance")).toBeUndefined();
    expect(nextHours(a)?.current).toBe(0.5);
  });

  it("los siguientes hitos van en orden fijo: racha, horas, natación, trote, desnivel, tenis, fútbol, fuerza", () => {
    const a = calc([
      log(day(1, 4), "gym", 40),
      log(day(1, 2), "football", 60),
      tennis(day(1, 0)),
      hike(day(1, 5), 120, { distanceM: 6000, elevationGainM: 300 }),
      run(day(1, 3), 5000, 30),
      swim(day(1, 1), 1000, 30),
    ]);
    expect(a.next.map((n) => familyOf(n.milestone))).toEqual([
      "streak", "hours", "swimming", "running", "elevation", "tennis", "football", "strength",
    ]);
  });
});

describe("sesiones por deporte: tenis, fútbol y fuerza (ADR 0041)", () => {
  type Sport = Extract<Milestone, { kind: "sessions" }>["sport"];
  const sessions = (sport: Sport, count: number): Milestone => ({ kind: "sessions", sport, count });
  const earnedIn = (a: Achievements) => a.earned.filter((e) => e.milestone.kind === "sessions");
  const nextIn = (a: Achievements, sport: Sport) => nextOf(a, (m) => m.kind === "sessions" && m.sport === sport);
  /** `n` registros en días seguidos que terminan el domingo pasado; el i-ésimo (desde 1) lleva id `${sportId}${i}`. */
  const many = (sportId: string, n: number): SessionLog[] =>
    Array.from({ length: n }, (_, i) => log(addDays(day(1, 6), i + 1 - n), sportId, 30, { id: `${sportId}${i + 1}` }));

  it.each<[string, Sport]>([
    ["tennis", "tennis"],
    ["football", "football"],
    ["gym", "strength"],
    ["bodyweight", "strength"],
  ])("%s: la 5.ª sesión gana el hito de %s, con su fecha y registro", (sportId, sport) => {
    const a = calc(many(sportId, 5));
    expect(earnedIn(a)).toEqual<EarnedMilestone[]>([{ milestone: sessions(sport, 5), date: day(1, 6), logId: `${sportId}5` }]);
    expect(nextIn(a, sport)).toEqual<NextMilestone>({ milestone: sessions(sport, 10), current: 5, target: 10, remaining: 5 });
  });

  it("con 4 sesiones todavía no hay hito y falta 1", () => {
    const a = calc(many("tennis", 4));
    expect(earnedIn(a)).toEqual([]);
    expect(nextIn(a, "tennis")).toEqual({ milestone: sessions("tennis", 5), current: 4, target: 5, remaining: 1 });
  });

  it("fuerza suma gimnasio y peso corporal en una sola cuenta", () => {
    const a = calc([...many("gym", 3), ...many("bodyweight", 3)]);
    expect(earnedIn(a).map((e) => e.milestone)).toEqual([sessions("strength", 5)]);
    expect(nextIn(a, "strength")).toMatchObject({ current: 6, target: 10, remaining: 4 });
  });

  it("dos sesiones el mismo día cuentan como dos y cruza la última en la entrada", () => {
    const logs = [...many("football", 3), log(day(0, 0), "football", 60, { id: "am" }), log(day(0, 0), "football", 60, { id: "pm" })];
    expect(earnedIn(calc(logs))).toEqual([{ milestone: sessions("football", 5), date: day(0, 0), logId: "pm" }]);
  });

  it("no cuenta registros inválidos ni posteriores a hoy, pero sí los de hoy", () => {
    const a = calc([...many("tennis", 3), tennis(TODAY), tennis(day(0, 0), 0), tennis(addDays(TODAY, 1))]);
    expect(earnedIn(a)).toEqual([]);
    expect(nextIn(a, "tennis")?.current).toBe(4);
  });

  it("solo aparece el deporte que registraste: otros deportes o registros inválidos no lo habilitan", () => {
    const a = calc([tennis(day(1, 0)), log(day(1, 1), "football", 0), swim(day(1, 2), 1000, 30)]);
    expect(a.next.map((n) => familyOf(n.milestone))).toEqual(["streak", "hours", "swimming", "tennis"]);
  });

  it("con 200 sesiones gana los seis hitos y ya no hay siguiente", () => {
    const a = calc(many("tennis", 200));
    expect(earnedIn(a).map((e) => [e.milestone, e.logId])).toEqual(
      ACHIEVEMENTS.SPORT_SESSIONS.map((n) => [sessions("tennis", n), `tennis${n}`]),
    );
    expect(nextIn(a, "tennis")).toBeUndefined();
  });

  it("con el historial cortado no hay hitos ni siguiente de sesiones", () => {
    const a = calc([...many("tennis", 6), ...many("gym", 6)], { historyComplete: false });
    expect(a.earned).toEqual([]);
    expect(a.next.map((n) => n.milestone.kind)).toEqual(["streak"]);
  });

  it("el mismo día van después del desnivel: tenis, fútbol y fuerza", () => {
    const a = calc([
      ...many("gym", 5),
      ...many("football", 5),
      ...many("tennis", 5),
      hike(day(1, 6), 120, { distanceM: 6000, elevationGainM: 1000 }),
    ]);
    const sameDay = a.earned.filter((e) => e.date === day(1, 6) && e.milestone.kind !== "hours" && e.milestone.kind !== "streak");
    expect(sameDay.map((e) => familyOf(e.milestone))).toEqual(["elevation", "tennis", "football", "strength"]);
  });
});

describe("orden de los logros ganados", () => {
  it("el mismo día: racha, horas, distancia de natación, distancia de trote, desnivel", () => {
    const logs = [
      swim(day(1, 0), 3000, 300),
      // el lunes de esta semana: un trote y una natación, en ese orden de entrada
      run(day(0, 0), 10000, 60),
      swim(day(0, 0), 2500, 300),
    ];
    const a = calc(logs);
    expect(a.earned.map((e) => [e.milestone, e.date])).toEqual([
      [{ kind: "streak", weeks: 2 }, day(0, 0)],
      [{ kind: "hours", hours: 10 }, day(0, 0)],
      [{ kind: "distance", sportId: "swimming", km: 5 }, day(0, 0)],
      [{ kind: "distance", sportId: "running", km: 10 }, day(0, 0)],
    ]);
  });

  it("entre días distintos, por fecha ascendente", () => {
    const logs = [run(day(1, 0), 10000, 60, { id: "r" }), tennis(day(3, 0), 300), tennis(day(2, 0), 300, { id: "t2" })];
    const a = calc(logs);
    expect(a.earned).toEqual<EarnedMilestone[]>([
      { milestone: { kind: "streak", weeks: 2 }, date: day(2, 0), logId: "t2" },
      { milestone: { kind: "hours", hours: 10 }, date: day(2, 0), logId: "t2" }, // 300 + 300 min
      { milestone: { kind: "distance", sportId: "running", km: 10 }, date: day(1, 0), logId: "r" },
    ]);
    expect(kindsOf(a).map((m) => m.kind)).toEqual(["streak", "hours", "distance"]);
    expect(a.currentStreak).toBe(3); // la semana en curso aún sin cumplir no la rompe
  });
});

describe("récords personales", () => {
  it("natación: el mejor ritmo entre sesiones de al menos 1.000 m, con el mejor anterior a esa fecha", () => {
    const a = calc([
      swim("2026-11-02", 1000, 25, { id: "A" }), // 150 s/100 m
      swim("2026-11-09", 800, 16, { id: "B" }), // 120 s/100 m, pero < 1.000 m: no comparable
      swim("2026-11-16", 1500, 33, { id: "C" }), // 132 s/100 m ← récord
      swim("2026-11-23", 1200, 27, { id: "D" }), // 135 s/100 m
    ]);
    expect(a.records.filter((r) => r.kind === "swim_pace")).toEqual<PersonalRecord[]>([
      { kind: "swim_pace", secPer100m: 132, distanceM: 1500, date: "2026-11-16", logId: "C", previousSecPer100m: 150, count: 3 },
    ]);
  });

  it("natación: con una sola sesión comparable igual es tu marca, sin anterior", () => {
    const a = calc([swim("2026-11-02", 1000, 25, { id: "A" }), swim("2026-11-09", 500, 9)]);
    expect(a.records).toEqual([
      { kind: "swim_pace", secPer100m: 150, distanceM: 1000, date: "2026-11-02", logId: "A", previousSecPer100m: null, count: 1 },
    ]);
  });

  it("natación: el ritmo se redondea al segundo", () => {
    // 1.100 m en 23 min = 125,45 s/100 m
    const a = calc([swim("2026-11-02", 1100, 23)]);
    expect(a.records).toEqual([
      { kind: "swim_pace", secPer100m: 125, distanceM: 1100, date: "2026-11-02", previousSecPer100m: null, count: 1 },
    ]);
  });

  it("natación: en empate gana la sesión más antigua", () => {
    const a = calc([
      swim("2026-11-16", 2000, 40, { id: "C" }), // 120
      swim("2026-11-02", 1000, 25, { id: "A" }), // 150
      swim("2026-11-09", 1000, 20, { id: "B" }), // 120 ← más antigua de las empatadas
    ]);
    expect(a.records).toEqual([
      { kind: "swim_pace", secPer100m: 120, distanceM: 1000, date: "2026-11-09", logId: "B", previousSecPer100m: 150, count: 3 },
    ]);
  });

  it("natación: una sesión del mismo día no cuenta como anterior", () => {
    const a = calc([swim("2026-11-16", 1000, 25, { id: "lenta" }), swim("2026-11-16", 1500, 33, { id: "rapida" })]);
    expect(a.records).toEqual([
      { kind: "swim_pace", secPer100m: 132, distanceM: 1500, date: "2026-11-16", logId: "rapida", previousSecPer100m: null, count: 2 },
    ]);
  });

  it("natación: un ritmo imposible no es récord", () => {
    // 1.000 m en 5 min = 200 m/min, sobre el máximo creíble
    const a = calc([swim("2026-11-02", 1000, 25, { id: "A" }), swim("2026-11-20", 1000, 5, { id: "error" })]);
    expect(a.records).toEqual([
      { kind: "swim_pace", secPer100m: 150, distanceM: 1000, date: "2026-11-02", logId: "A", previousSecPer100m: null, count: 1 },
    ]);
  });

  it("trote: el mejor ritmo entre salidas de al menos 3 km, ignorando velocidades no creíbles", () => {
    const a = calc([
      run("2026-11-01", 5000, 27, { id: "r1" }), // 324 s/km
      run("2026-11-08", 2000, 8, { id: "corta" }), // 240 s/km, pero < 3 km
      run("2026-11-15", 3000, 15, { id: "r2" }), // 300 s/km ← récord
      run("2026-11-22", 3000, 5, { id: "error" }), // 36 km/h: imposible
    ]);
    expect(a.records).toEqual<PersonalRecord[]>([
      { kind: "run_pace", secPerKm: 300, distanceM: 3000, date: "2026-11-15", logId: "r2", previousSecPerKm: 324, count: 2 },
    ]);
  });

  it("ruta: récord cuando mejoraste tu tiempo en el mismo cerro (sin importar mayúsculas ni tildes)", () => {
    const a = calc([
      hike("2026-10-01", 300, { routeName: "La Campana", id: "c1" }),
      hike("2026-10-20", 280, { routeName: "la campaña", id: "c2" }),
      hike("2026-11-10", 290, { routeName: "  La Campaña  ", id: "c3" }),
    ]);
    expect(a.records).toEqual<PersonalRecord[]>([
      { kind: "route_time", route: "La Campaña", durationMin: 280, date: "2026-10-20", logId: "c2", previousMin: 300, times: 3, assumed: true },
    ]);
  });

  it("ruta: si el mejor tiempo es el de la primera vez (nunca mejoraste), no hay récord", () => {
    const a = calc([
      hike("2026-10-01", 250, { routeName: "Manquehue" }),
      hike("2026-10-20", 280, { routeName: "Manquehue" }),
    ]);
    expect(a.records).toEqual([]);
  });

  it("ruta: con un solo registro no hay récord", () => {
    expect(calc([hike("2026-10-01", 250, { routeName: "Manquehue" })]).records).toEqual([]);
  });

  it("ruta: en empate gana el más antiguo; si ese es el primero, no hay récord", () => {
    const empateConPrimero = calc([
      hike("2026-10-01", 280, { routeName: "Manquehue" }),
      hike("2026-10-20", 280, { routeName: "Manquehue" }),
    ]);
    expect(empateConPrimero.records).toEqual([]);

    const empatePosterior = calc([
      hike("2026-11-10", 280, { routeName: "Manquehue", id: "m3" }),
      hike("2026-10-01", 300, { routeName: "Manquehue", id: "m1" }),
      hike("2026-10-20", 280, { routeName: "Manquehue", id: "m2" }),
    ]);
    expect(empatePosterior.records).toEqual([
      { kind: "route_time", route: "Manquehue", durationMin: 280, date: "2026-10-20", logId: "m2", previousMin: 300, times: 3, assumed: true },
    ]);
  });

  it("ruta: los registros inválidos no cuentan en times ni como tiempo", () => {
    const a = calc([
      hike("2026-10-01", 300, { routeName: "Manquehue" }),
      hike("2026-10-10", 0, { routeName: "Manquehue" }),
      hike("2026-10-20", 280, { routeName: "Manquehue" }),
    ]);
    expect(a.records).toEqual([
      { kind: "route_time", route: "Manquehue", durationMin: 280, date: "2026-10-20", previousMin: 300, times: 2, assumed: true },
    ]);
  });

  it("ruta: varias rutas mejoradas se ordenan por fecha del récord, la más reciente primero", () => {
    const a = calc([
      hike("2026-10-01", 300, { routeName: "La Campana" }),
      hike("2026-10-20", 280, { routeName: "La Campana" }),
      hike("2026-10-05", 120, { routeName: "Manquehue" }),
      hike("2026-11-05", 110, { routeName: "Manquehue" }),
    ]);
    expect(a.records.map((r) => (r.kind === "route_time" ? r.route : r.kind))).toEqual(["Manquehue", "La Campana"]);
  });

  it("gimnasio: los mejores pesos tal como los entrega bestWeights", () => {
    const gymRows: (GymRow & { date: ISODate })[] = [
      { exercise: "Press banca", sets: 3, reps: 8, kg: 40, date: "2026-11-01" },
      { exercise: "Press banca", sets: 3, reps: 8, kg: 50, date: "2026-11-15" },
      { exercise: "Sentadilla", sets: 3, reps: 5, kg: 60, date: "2026-11-08" },
      { exercise: "Plancha", sets: 3, reps: 1, kg: null, date: "2026-11-08" },
    ];
    const a = calc([], { gymRows });
    const days: Record<string, number> = { "press banca": 2, sentadilla: 1 };
    const expected = bestWeights(gymRows).map((b) => ({ kind: "gym_weight" as const, exercise: b.exercise, kg: b.kg, date: b.date, days: days[b.key] }));
    expect(expected.length).toBeGreaterThan(0);
    expect(a.records).toEqual(expected);
  });

  it("los récords van en orden: natación, trote, rutas y gimnasio", () => {
    const a = calc(
      [
        hike("2026-10-01", 300, { routeName: "La Campana" }),
        hike("2026-10-20", 280, { routeName: "La Campana" }),
        run("2026-11-15", 3000, 15),
        swim("2026-11-02", 1000, 25),
      ],
      { gymRows: [{ exercise: "Sentadilla", sets: 3, reps: 5, kg: 60, date: "2026-11-08" }] },
    );
    expect(a.records.map((r) => r.kind)).toEqual(["swim_pace", "run_pace", "route_time", "gym_weight"]);
  });
});

describe("registros inválidos, futuros y orden de entrada", () => {
  it("ignora registros con duración inválida en racha, horas y distancia", () => {
    const logs = [
      tennis(day(1, 0), 0),
      tennis(day(1, 1), -30),
      tennis(day(0, 0), Number.NaN),
      tennis(day(0, 1), 700), // sobre el máximo de 600 min
      swim(day(0, 2), 5000, Number.POSITIVE_INFINITY),
    ];
    const a = calc(logs);
    expect(a.currentStreak).toBe(0);
    expect(a.earned).toEqual([]);
    expect(a.next.map((n) => familyOf(n.milestone))).toEqual(["streak", "hours"]);
    expect(nextHours(a)?.current).toBe(0);
  });

  it("ignora registros con fecha posterior a hoy", () => {
    const logs = [
      tennis(day(0, 5), 600, { id: "sabado" }), // sábado de esta semana: todavía no ocurre
      run("2027-01-04", 20000, 120),
      tennis(day(1, 0), 30),
    ];
    const a = calc(logs);
    expect(a.currentStreak).toBe(1);
    expect(a.earned).toEqual([]);
    expect(nextHours(a)?.current).toBe(0.5);
    expect(nextOf(a, (m) => m.kind === "distance")).toBeUndefined();
  });

  it("el resultado no depende del orden en que llegan los registros (salvo empates del mismo día)", () => {
    const logs = [
      tennis(day(6, 0), 300, { id: "t1" }),
      swim(day(5, 1), 3000, 300, { id: "s1" }),
      run(day(4, 2), 10000, 60, { id: "r1" }),
      hike(day(3, 5), 240, { routeName: "Manquehue", elevationGainM: 600, distanceM: 9000, id: "h1" }),
      swim(day(2, 1), 2500, 60, { id: "s2" }),
      hike(day(1, 5), 220, { routeName: "manquehue", elevationGainM: 600, distanceM: 9000, id: "h2" }),
      tennis(day(0, 0), 90, { id: "t2" }),
    ];
    const input = { gymRows: [{ exercise: "Sentadilla", sets: 3, reps: 5, kg: 60, date: "2026-11-08" }] };
    expect(calc([...logs].reverse(), input)).toEqual(calc(logs, input));
    const shuffled = [3, 0, 6, 1, 5, 2, 4].map((i) => logs[i]!);
    expect(calc(shuffled, input)).toEqual(calc(logs, input));
  });
});

describe("historial cortado (historyComplete: false)", () => {
  const logs = [
    swim(day(3, 0), 3000, 300, { id: "s1" }),
    swim(day(2, 0), 2500, 300, { id: "s2" }),
    run(day(1, 0), 10000, 60, { id: "r1" }),
    hike(day(0, 0), 200, { distanceM: 8000, elevationGainM: 1200, routeName: "Manquehue" }),
  ];
  const gymRows = [{ exercise: "Sentadilla", sets: 3, reps: 5, kg: 60, date: "2026-11-08" }];

  it("solo da la racha actual y el siguiente hito: sin hitos ganados (fechas no confiables), acumulados ni récords", () => {
    const a = calc(logs, { historyComplete: false, gymRows });
    expect(a.earned).toEqual([]);
    expect(a.next).toEqual([{ milestone: { kind: "streak", weeks: 8 }, current: 4, target: 8, remaining: 4 }]);
    expect(a.records).toEqual([]);
    expect(a.currentStreak).toBe(4);
  });

  it("con el historial completo (por defecto) sí da acumulados y récords", () => {
    const a = calc(logs, { gymRows });
    expect(a.earned.some((e) => e.milestone.kind === "hours")).toBe(true);
    expect(a.earned.some((e) => e.milestone.kind === "distance")).toBe(true);
    expect(a.earned.some((e) => e.milestone.kind === "elevation")).toBe(true);
    expect(a.records.length).toBeGreaterThan(0);
  });
});

describe("récord de cerro — solo frente a salidas comparables (ADR 0020)", () => {
  it("una salida anterior con el mismo nombre pero otra ruta (más corta) no sirve de 'antes'", () => {
    const a = calc([
      hike(day(3, 5), 240, { routeName: "Cerro Manquehue", distanceM: 4000, elevationGainM: 600 }),
      hike(day(1, 5), 180, { routeName: "Cerro Manquehue", distanceM: 9000, elevationGainM: 900 }),
    ]);
    expect(a.records.filter((r) => r.kind === "route_time")).toEqual([]);
  });
  it("con una salida anterior comparable, sí es récord", () => {
    const a = calc([
      hike(day(3, 5), 240, { routeName: "Cerro Manquehue", distanceM: 9000, elevationGainM: 900 }),
      hike(day(1, 5), 200, { routeName: "cerro manquehue", distanceM: 9300, elevationGainM: 880 }),
    ]);
    expect(a.records.filter((r) => r.kind === "route_time")).toEqual([
      { kind: "route_time", route: "cerro manquehue", durationMin: 200, date: day(1, 5), previousMin: 240, times: 2, assumed: false },
    ]);
  });
  it("nombres vacíos o de otros deportes no forman rutas", () => {
    const a = calc([hike(day(2, 5), 200, { routeName: "   " }), hike(day(1, 5), 150, { routeName: "   " }), run(day(1, 2), 3000, 20, { routeName: "Parque" }), run(day(0, 1), 3000, 18, { routeName: "Parque" })]);
    expect(a.records.filter((r) => r.kind === "route_time")).toEqual([]);
  });
});

describe("revisión: récords y constancia", () => {
  it("ritmo: si la primera fue la mejor y hubo otras después, previous es null pero count dice que hubo más", () => {
    const a = calc([swim("2026-11-02", 1000, 20, { id: "A" }), swim("2026-11-09", 1000, 25), swim("2026-11-16", 1200, 30)]);
    expect(a.records).toEqual([
      { kind: "swim_pace", secPer100m: 120, distanceM: 1000, date: "2026-11-02", logId: "A", previousSecPer100m: null, count: 3 },
    ]);
  });
  it("cerro: si a una salida le falta distancia o desnivel, el récord dice que se supuso comparable", () => {
    const a = calc([
      hike(day(3, 5), 240, { routeName: "Manquehue" }),
      hike(day(1, 5), 200, { routeName: "Manquehue", distanceM: 9000, elevationGainM: 900 }),
    ]);
    expect(a.records).toEqual([
      expect.objectContaining({ kind: "route_time", previousMin: 240, assumed: true }),
    ]);
  });
  it("gimnasio: cuenta en cuántos días distintos hiciste el ejercicio con kg", () => {
    const a = calc([], {
      gymRows: [
        { exercise: "Sentadilla", sets: 3, reps: 5, kg: 60, date: "2026-11-08" },
        { exercise: "sentadilla", sets: 3, reps: 5, kg: 70, date: "2026-11-08" },
        { exercise: "Dominadas", sets: 3, reps: 5, kg: null, date: "2026-11-09" },
      ],
    });
    expect(a.records).toEqual([{ kind: "gym_weight", exercise: "Sentadilla", kg: 70, date: "2026-11-08", days: 1 }]);
  });
  it("un registro con fecha muy antigua no rompe nada (y se calcula rápido)", () => {
    const t = Date.now();
    const a = calc([tennis("1990-01-03"), tennis(day(0, 0)), tennis(day(0, 1)), tennis(day(0, 2))]);
    expect(Date.now() - t).toBeLessThan(500);
    expect(a.currentStreak).toBe(1);
  });
});

describe("achievementsOfLog: lo que logró un registro (tarjeta tras la sesión)", () => {
  const empty: Achievements = { earned: [], next: [], records: [], currentStreak: 0 };
  const withAll = (earned: EarnedMilestone[], records: PersonalRecord[]): Achievements => ({ ...empty, earned, records });

  it("se exporta también desde el índice del paquete", () => {
    expect(typeof (core as Record<string, unknown>).achievementsOfLog).toBe("function");
  });

  it("un registro que cruza la racha de 2 semanas y las 10 horas destaca ambos hitos, en el orden de earned", () => {
    const a = calc([tennis(day(1, 0), 300, { id: "a" }), tennis(day(0, 0), 300, { id: "b" })]);
    expect(achievementsOfLog(a, "b")).toEqual({
      milestones: [
        { kind: "streak", weeks: 2 },
        { kind: "hours", hours: 10 },
      ],
      records: [],
    });
  });

  it("un registro que no gatilló nada no destaca nada", () => {
    const a = calc([tennis(day(1, 0), 300, { id: "a" }), tennis(day(0, 0), 300, { id: "b" })]);
    expect(achievementsOfLog(a, "a")).toEqual({ milestones: [], records: [] });
  });

  it("un logId que no existe no destaca nada", () => {
    const a = calc([tennis(day(1, 0), 300, { id: "a" }), tennis(day(0, 0), 300, { id: "b" })]);
    expect(achievementsOfLog(a, "zzz")).toEqual({ milestones: [], records: [] });
  });

  it("logros vacíos: no destaca nada", () => {
    expect(achievementsOfLog(empty, "a")).toEqual({ milestones: [], records: [] });
  });

  it("logId vacío no destaca nada, aunque haya entradas con logId vacío", () => {
    const a = withAll(
      [{ milestone: { kind: "hours", hours: 10 }, date: day(0, 0), logId: "" }, { milestone: { kind: "streak", weeks: 2 }, date: day(0, 0) }],
      [{ kind: "route_time", route: "Manquehue", durationMin: 200, date: day(0, 0), logId: "", previousMin: 240, times: 2, assumed: false }],
    );
    expect(achievementsOfLog(a, "")).toEqual({ milestones: [], records: [] });
  });

  it("conserva el orden de earned y de records tal como vienen", () => {
    const a = withAll(
      [
        { milestone: { kind: "elevation", meters: 1000 }, date: day(0, 0), logId: "x" },
        { milestone: { kind: "streak", weeks: 4 }, date: day(0, 0), logId: "otro" },
        { milestone: { kind: "hours", hours: 25 }, date: day(0, 0), logId: "x" },
      ],
      [
        { kind: "route_time", route: "Manquehue", durationMin: 200, date: day(0, 0), logId: "x", previousMin: 240, times: 3, assumed: false },
        { kind: "run_pace", secPerKm: 300, distanceM: 5000, date: day(0, 0), logId: "x", previousSecPerKm: 330, count: 4 },
        { kind: "swim_pace", secPer100m: 110, distanceM: 1500, date: day(0, 0), logId: "x", previousSecPer100m: 120, count: 5 },
      ],
    );
    const r = achievementsOfLog(a, "x");
    expect(r.milestones).toEqual([
      { kind: "elevation", meters: 1000 },
      { kind: "hours", hours: 25 },
    ]);
    expect(r.records.map((x) => x.kind)).toEqual(["route_time", "run_pace", "swim_pace"]);
  });

  it("récord de ritmo nadando que mejora uno anterior sí se destaca en ese registro", () => {
    const a = calc([swim(day(3, 0), 1000, 25, { id: "s1" }), swim(day(1, 0), 1000, 20, { id: "s2" })]);
    const r = achievementsOfLog(a, "s2");
    expect(r.records).toEqual([
      { kind: "swim_pace", secPer100m: 120, distanceM: 1000, date: day(1, 0), logId: "s2", previousSecPer100m: 150, count: 2 },
    ]);
    expect(achievementsOfLog(a, "s1").records).toEqual([]);
  });

  it("récord de ritmo trotando que mejora uno anterior sí se destaca en ese registro", () => {
    const a = calc([run(day(3, 0), 5000, 30, { id: "r1" }), run(day(1, 0), 5000, 25, { id: "r2" })]);
    expect(achievementsOfLog(a, "r2").records).toEqual([
      { kind: "run_pace", secPerKm: 300, distanceM: 5000, date: day(1, 0), logId: "r2", previousSecPerKm: 360, count: 2 },
    ]);
  });

  it("primera sesión comparable de natación (count 1, sin anterior) no se destaca como récord", () => {
    const a = calc([swim(day(1, 0), 1000, 20, { id: "s" })]);
    expect(a.records).toEqual([expect.objectContaining({ kind: "swim_pace", logId: "s", previousSecPer100m: null, count: 1 })]);
    expect(achievementsOfLog(a, "s").records).toEqual([]);
  });

  it("primera salida comparable trotando (sin anterior) no se destaca, aunque ninguna posterior la supere", () => {
    const a = calc([run(day(3, 0), 5000, 25, { id: "r1" }), run(day(1, 0), 5000, 30, { id: "r2" })]);
    expect(a.records).toEqual([expect.objectContaining({ kind: "run_pace", logId: "r1", previousSecPerKm: null, count: 2 })]);
    expect(achievementsOfLog(a, "r1").records).toEqual([]);
    expect(achievementsOfLog(a, "r2").records).toEqual([]);
  });

  it("el récord vigente de otra sesión no aparece en la tarjeta del registro nuevo", () => {
    const a = calc([
      swim(day(4, 0), 1000, 25, { id: "s1" }),
      swim(day(3, 0), 1000, 20, { id: "s2" }),
      swim(day(0, 0), 1000, 24, { id: "s3" }),
    ]);
    expect(a.records).toEqual([expect.objectContaining({ kind: "swim_pace", logId: "s2" })]);
    expect(achievementsOfLog(a, "s3")).toEqual({ milestones: [], records: [] });
  });

  it("mejor tiempo en un cerro se destaca en el registro que lo logró", () => {
    const a = calc([
      hike(day(3, 5), 240, { id: "h1", routeName: "Manquehue", distanceM: 9000, elevationGainM: 900 }),
      hike(day(1, 5), 200, { id: "h2", routeName: "Manquehue", distanceM: 9000, elevationGainM: 900 }),
    ]);
    expect(achievementsOfLog(a, "h2").records).toEqual([
      expect.objectContaining({ kind: "route_time", logId: "h2", previousMin: 240, assumed: false }),
    ]);
    expect(achievementsOfLog(a, "h1").records).toEqual([]);
  });

  it("mejor tiempo en un cerro con comparación supuesta (assumed) igual se destaca: la UI lo aclara", () => {
    const a = calc([
      hike(day(3, 5), 240, { id: "h1", routeName: "Manquehue" }),
      hike(day(1, 5), 200, { id: "h2", routeName: "Manquehue", distanceM: 9000, elevationGainM: 900 }),
    ]);
    expect(achievementsOfLog(a, "h2").records).toEqual([
      expect.objectContaining({ kind: "route_time", logId: "h2", previousMin: 240, assumed: true }),
    ]);
  });

  it("los récords de peso del gimnasio nunca se destacan (la tarjeta del gimnasio ya muestra los pesos)", () => {
    const a = calc([log(day(1, 0), "gym", 60, { id: "g" })], {
      gymRows: [{ exercise: "Sentadilla", sets: 3, reps: 5, kg: 70, date: day(1, 0) }],
    });
    expect(a.records).toEqual([expect.objectContaining({ kind: "gym_weight" })]);
    expect(achievementsOfLog(a, "g").records).toEqual([]);
  });

  it("un récord de gimnasio nunca se destaca aunque traiga un logId que coincida", () => {
    const gymWithId = { kind: "gym_weight", exercise: "Sentadilla", kg: 70, date: day(1, 0), days: 1, logId: "g" } as unknown as PersonalRecord;
    expect(achievementsOfLog(withAll([], [gymWithId]), "g").records).toEqual([]);
  });

  it("hitos y récord en el mismo registro se destacan juntos", () => {
    const a = calc([swim(day(1, 0), 5000, 150, { id: "s1" }), swim(day(0, 0), 5000, 120, { id: "s2" })]);
    const r = achievementsOfLog(a, "s2");
    expect(r.milestones).toEqual(expect.arrayContaining([
      { kind: "streak", weeks: 2 },
      { kind: "distance", sportId: "swimming", km: 10 },
    ]));
    expect(r.records).toEqual([expect.objectContaining({ kind: "swim_pace", logId: "s2", previousSecPer100m: 180 })]);
  });

  it("no modifica los logros recibidos", () => {
    const a = calc([tennis(day(1, 0), 300, { id: "a" }), tennis(day(0, 0), 300, { id: "b" })]);
    const copy = structuredClone(a);
    achievementsOfLog(a, "b");
    expect(a).toEqual(copy);
  });
});
