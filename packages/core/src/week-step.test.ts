import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { MAX_SESSION_MIN, MAX_STREAK_WEEKS } from "./metrics";
import type { ISODate, SessionLog } from "./types";
import { weekStep } from "./week-step";

// "Hoy": jueves 2026-12-10; la semana en curso va del lunes 2026-12-07 al domingo 2026-12-13.
const MON = "2026-12-07";
const TUE = "2026-12-08";
const WED = "2026-12-09";
const TODAY = "2026-12-10";
const SUN = "2026-12-13";

const log = (date: ISODate, durationMin = 45, sportId = "tennis"): SessionLog => ({ date, sportId, durationMin, source: "manual" });
const on = (...dates: ISODate[]): SessionLog[] => dates.map((d) => log(d));
/** `days` días con registro (desde el lunes) en cada una de las `weeks` semanas anteriores a la de MON. */
const pastWeeks = (weeks: number, days: number): SessionLog[] =>
  Array.from({ length: weeks }, (_, w) => Array.from({ length: days }, (_, d) => log(addDays(MON, -7 * (w + 1) + d)))).flat();

describe("weekStep: tipos", () => {
  it("day: suma un día sin llegar a la meta y la racha no cambia", () => {
    expect(weekStep([...pastWeeks(2, 3), ...on(MON, TODAY)], TODAY, TODAY, 3)).toEqual({
      kind: "day", daysBefore: 1, daysAfter: 2, targetDays: 3, streakBefore: 2, streakAfter: 2,
    });
  });

  it("goal: el día que cumple la meta suma una semana a la racha", () => {
    expect(weekStep([...pastWeeks(2, 3), ...on(MON, TUE, TODAY)], TODAY, TODAY, 3)).toEqual({
      kind: "goal", daysBefore: 2, daysAfter: 3, targetDays: 3, streakBefore: 2, streakAfter: 3,
    });
  });

  it("extra: con la meta ya cumplida suma el día, pero no la racha", () => {
    expect(weekStep([...pastWeeks(1, 2), ...on(MON, TUE, TODAY)], TODAY, TODAY, 2)).toEqual({
      kind: "extra", daysBefore: 2, daysAfter: 3, targetDays: 2, streakBefore: 2, streakAfter: 2,
    });
  });

  it("same_day: una segunda sesión el mismo día no suma días ni racha, aunque la meta esté cumplida", () => {
    expect(weekStep([...on(MON, TODAY), log(TODAY, 30, "swimming")], TODAY, TODAY, 2)).toEqual({
      kind: "same_day", daysBefore: 2, daysAfter: 2, targetDays: 2, streakBefore: 1, streakAfter: 1,
    });
  });

  it("no_goal: con meta 0 cuenta los días, sin racha", () => {
    expect(weekStep(on(MON, TODAY), TODAY, TODAY, 0)).toEqual({
      kind: "no_goal", daysBefore: 1, daysAfter: 2, targetDays: 0, streakBefore: 0, streakAfter: 0,
    });
  });

  it("no_goal: también con meta 8, y tiene prioridad sobre same_day", () => {
    expect(weekStep(on(TODAY, TODAY), TODAY, TODAY, 8)).toMatchObject({ kind: "no_goal", daysBefore: 1, daysAfter: 1, targetDays: 8 });
  });
});

describe("weekStep: fechas", () => {
  it("null si la fecha es de otra semana o futura, aunque tenga registro", () => {
    const lastSunday = addDays(MON, -1);
    const tomorrow = addDays(TODAY, 1);
    const logs = on(lastSunday, TODAY, tomorrow);
    expect(weekStep(logs, lastSunday, TODAY, 3)).toBeNull();
    expect(weekStep(logs, tomorrow, TODAY, 3)).toBeNull();
  });

  it("los registros futuros o de la semana anterior no suman días", () => {
    const logs = on(addDays(MON, -1), TODAY, addDays(TODAY, 1), SUN);
    expect(weekStep(logs, TODAY, TODAY, 3)).toMatchObject({ kind: "day", daysBefore: 0, daysAfter: 1 });
  });

  it("el lunes parte la semana desde cero", () => {
    expect(weekStep([...pastWeeks(1, 3), ...on(MON)], MON, MON, 3)).toEqual({
      kind: "day", daysBefore: 0, daysAfter: 1, targetDays: 3, streakBefore: 1, streakAfter: 1,
    });
  });

  it("el domingo todavía pertenece a la semana y puede cumplir la meta", () => {
    expect(weekStep(on(MON, TUE, SUN), SUN, SUN, 3)).toMatchObject({ kind: "goal", daysBefore: 2, daysAfter: 3 });
  });

  it("un día pasado de esta semana registrado hoy también puede cumplir la meta", () => {
    expect(weekStep(on(MON, TODAY, WED), WED, TODAY, 3)).toMatchObject({ kind: "goal", daysBefore: 2, daysAfter: 3, streakBefore: 0, streakAfter: 1 });
  });

  it("la semana que cruza el cambio de año se cuenta completa", () => {
    // Lunes 2026-12-28 a viernes 2027-01-01.
    expect(weekStep(on("2026-12-28", "2026-12-31", "2027-01-01"), "2027-01-01", "2027-01-01", 3)).toEqual({
      kind: "goal", daysBefore: 2, daysAfter: 3, targetDays: 3, streakBefore: 0, streakAfter: 1,
    });
  });
});

describe("weekStep: registros inválidos", () => {
  it("null sin registros o si los de ese día son todos inválidos", () => {
    expect(weekStep([], TODAY, TODAY, 3)).toBeNull();
    const invalid = [0, -10, Number.NaN, MAX_SESSION_MIN + 1].map((min) => log(TODAY, min));
    expect(weekStep([...on(MON), ...invalid], TODAY, TODAY, 3)).toBeNull();
  });

  it("un registro inválido el mismo día no lo convierte en same_day, ni suma en otro día", () => {
    expect(weekStep([log(MON, 0), log(TODAY, 0), log(TODAY)], TODAY, TODAY, 3)).toMatchObject({ kind: "day", daysBefore: 0, daysAfter: 1 });
  });
});

describe("weekStep: meta de la semana y racha", () => {
  it("usa la meta propia de esta semana en vez de la del perfil", () => {
    expect(weekStep([...pastWeeks(1, 4), ...on(MON, TODAY)], TODAY, TODAY, 4, { [MON]: 2 })).toEqual({
      kind: "goal", daysBefore: 1, daysAfter: 2, targetDays: 2, streakBefore: 1, streakAfter: 2,
    });
  });

  it("una meta propia de 0 es no_goal y conserva la racha anterior", () => {
    expect(weekStep([...pastWeeks(2, 3), ...on(TODAY)], TODAY, TODAY, 3, { [MON]: 0 })).toEqual({
      kind: "no_goal", daysBefore: 0, daysAfter: 1, targetDays: 0, streakBefore: 2, streakAfter: 2,
    });
  });

  it("con meta de 1 día, el primer registro lleva la racha de 0 a 1", () => {
    expect(weekStep(on(TODAY), TODAY, TODAY, 1)).toEqual({
      kind: "goal", daysBefore: 0, daysAfter: 1, targetDays: 1, streakBefore: 0, streakAfter: 1,
    });
  });

  it("si la semana pasada no se cumplió, la racha está cortada y vuelve a 1", () => {
    const older = pastWeeks(4, 2).filter((l) => l.date < addDays(MON, -7));
    expect(weekStep([...older, ...on(addDays(MON, -7), MON, TODAY)], TODAY, TODAY, 2)).toMatchObject({ kind: "goal", streakBefore: 0, streakAfter: 1 });
  });

  it("la racha llega al tope de 52 y desde ahí no sube más", () => {
    expect(MAX_STREAK_WEEKS).toBe(52);
    const step = (weeks: number) => weekStep([...pastWeeks(weeks, 1), ...on(TODAY)], TODAY, TODAY, 1);
    expect(step(51)).toMatchObject({ kind: "goal", streakBefore: 51, streakAfter: 52 });
    expect(step(52)).toMatchObject({ kind: "goal", streakBefore: 52, streakAfter: 52 });
    expect(step(60)).toMatchObject({ kind: "goal", streakBefore: 52, streakAfter: 52 });
  });
});
