import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, achievements, type Achievements, type EarnedMilestone, type Milestone, type NextMilestone } from "./achievements";
import { bullParts, closestPart, type BullPart, type BullPartState } from "./bull";
import { addDays } from "./dates";
import type { ISODate, SessionLog } from "./types";

// "Hoy": jueves 2026-12-10; la semana en curso parte el lunes 2026-12-07.
const TODAY = "2026-12-10";
const monday = (weeksAgo: number): ISODate => addDays("2026-12-07", -7 * weeksAgo);

const log = (date: ISODate, sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
  ...extra,
});
const calc = (logs: SessionLog[]) => achievements({ logs, today: TODAY, targetDays: 1 });

const ORDER: BullPart[] = ["horns", "head", "goggles", "headband", "bell"];
const FAMILIES: Record<BullPart, { thresholds: readonly number[]; make: (v: number) => Milestone }> = {
  horns: { thresholds: ACHIEVEMENTS.STREAK_WEEKS, make: (weeks) => ({ kind: "streak", weeks }) },
  head: { thresholds: ACHIEVEMENTS.TOTAL_HOURS, make: (hours) => ({ kind: "hours", hours }) },
  goggles: { thresholds: ACHIEVEMENTS.SWIM_KM, make: (km) => ({ kind: "distance", sportId: "swimming", km }) },
  headband: { thresholds: ACHIEVEMENTS.RUN_KM, make: (km) => ({ kind: "distance", sportId: "running", km }) },
  bell: { thresholds: ACHIEVEMENTS.HIKE_ELEVATION_M, make: (meters) => ({ kind: "elevation", meters }) },
};

const earnedOf = (part: BullPart, value: number): EarnedMilestone => ({ milestone: FAMILIES[part].make(value), date: "2026-12-01" });
const nextOf = (part: BullPart, current: number, target: number): NextMilestone => ({
  milestone: FAMILIES[part].make(target),
  current,
  target,
  remaining: target - current,
});
const made = (earned: EarnedMilestone[], next: NextMilestone[] = []): Achievements => ({ earned, next, records: [], currentStreak: 0 });
const partOf = (a: Achievements, part: BullPart): BullPartState => bullParts(a).find((p) => p.part === part)!;
const state = (part: BullPart, next: NextMilestone | null): BullPartState => ({
  part,
  level: 0,
  max: FAMILIES[part].thresholds.length,
  earned: [],
  next,
});

describe("bullParts", () => {
  it("devuelve siempre las 5 piezas en orden, con el máximo de cada familia", () => {
    const parts = bullParts(made([]));
    expect(parts.map((p) => p.part)).toEqual(ORDER);
    expect(parts.map((p) => p.max)).toEqual([6, 7, 6, 6, 5]);
    expect(parts.map((p) => p.max)).toEqual(ORDER.map((p) => FAMILIES[p].thresholds.length));
  });

  it("sin registros todo queda en nivel 0 y los deportes nunca practicados no ofrecen siguiente", () => {
    const parts = bullParts(calc([]));
    expect(parts.every((p) => p.level === 0 && p.earned.length === 0)).toBe(true);
    expect(parts.map((p) => p.next?.target ?? null)).toEqual([2, 10, null, null, null]);
  });

  it("asigna cada hito y cada siguiente a la pieza de su familia, sin mezclar natación con trote", () => {
    // El umbral ganado identifica a la familia; el orden de entrada va al revés que el de las piezas.
    const reversed = [...ORDER].reverse();
    const a = made(
      reversed.map((p) => earnedOf(p, FAMILIES[p].thresholds[0]!)),
      reversed.map((p) => nextOf(p, 0, FAMILIES[p].thresholds[1]!)),
    );
    for (const p of bullParts(a)) {
      const { make, thresholds } = FAMILIES[p.part];
      expect(p.earned.map((e) => e.milestone)).toEqual([make(thresholds[0]!)]);
      expect(p.next?.milestone).toEqual(make(thresholds[1]!));
      expect(p.level).toBe(1);
    }
  });

  it("con registros reales sube solo las piezas que corresponden", () => {
    const parts = bullParts(
      calc([
        log(monday(0), "swimming", 300, { distanceM: 10000 }),
        log(addDays(monday(0), 1), "hiking", 300, { elevationGainM: 1200 }),
      ]),
    );
    // 10 horas en total, 10 km nadados y 1.200 m de desnivel; sin trote ni racha de 2 semanas.
    expect(parts.map((p) => p.level)).toEqual([0, 1, 2, 0, 1]);
    expect(parts.map((p) => p.next?.target ?? null)).toEqual([2, 25, 25, null, 5000]);
  });

  it("una familia completa llega al máximo y no tiene siguiente", () => {
    const parts = bullParts(made(ORDER.flatMap((p) => FAMILIES[p].thresholds.map((v) => earnedOf(p, v)))));
    for (const p of parts) {
      expect(p.level).toBe(p.max);
      expect(p.earned).toHaveLength(p.level);
      expect(p.next).toBeNull();
    }
  });

  it("la racha rota no baja el nivel de los cuernos", () => {
    // Cuatro semanas seguidas que terminaron hace 6: la racha actual es 0.
    const a = calc([9, 8, 7, 6].map((k) => log(monday(k), "tennis", 30)));
    expect(a.currentStreak).toBe(0);
    const horns = partOf(a, "horns");
    expect(horns.level).toBe(2);
    expect(horns.earned.map((e) => e.milestone)).toEqual([2, 4].map((weeks) => ({ kind: "streak", weeks })));
    expect(horns.next).toMatchObject({ current: 0, target: 8 });
  });

  it("si se borra o corrige un registro, el nivel baja al recalcular", () => {
    const first = log(monday(1), "swimming", 120, { distanceM: 5000 });
    const second = log(monday(0), "swimming", 120, { distanceM: 5000 });
    expect(partOf(calc([first, second]), "goggles").level).toBe(2);
    expect(partOf(calc([first]), "goggles").level).toBe(1);
    expect(partOf(calc([first, { ...second, distanceM: 1000 }]), "goggles").level).toBe(1);
    expect(partOf(calc([]), "goggles").level).toBe(0);
  });

  it("ordena los hitos por umbral numérico y conserva su fecha y registro", () => {
    const hundred = { ...earnedOf("goggles", 100), date: "2026-11-01", logId: "x" };
    const { earned } = partOf(made([hundred, earnedOf("goggles", 25), earnedOf("goggles", 5), earnedOf("goggles", 10)]), "goggles");
    expect(earned.map((e) => e.milestone)).toEqual([5, 10, 25, 100].map(FAMILIES.goggles.make));
    expect(earned[3]).toEqual(hundred);
  });

  it("no muta la entrada", () => {
    const a = made([earnedOf("head", 25), earnedOf("horns", 2), earnedOf("head", 10)], [nextOf("head", 30, 50)]);
    const copy = structuredClone(a);
    bullParts(a);
    expect(a).toEqual(copy);
  });
});

describe("closestPart", () => {
  it("elige la mayor proporción avanzada, no lo que menos falta en números", () => {
    // Cuernos: falta 1 (50%). Campana: faltan 500 (90%).
    const parts = [state("horns", nextOf("horns", 1, 2)), state("bell", nextOf("bell", 4500, 5000))];
    expect(closestPart(parts)?.part).toBe("bell");
  });

  it("en un empate gana la primera en el orden de las piezas", () => {
    const a = made([], [nextOf("bell", 500, 1000), nextOf("goggles", 5, 10), nextOf("head", 1, 10)]);
    expect(closestPart(bullParts(a))?.part).toBe("goggles");
  });

  it("devuelve null si no hay piezas o ninguna tiene siguiente", () => {
    expect(closestPart([])).toBeNull();
    expect(closestPart(ORDER.map((p) => state(p, null)))).toBeNull();
  });

  it("con todo en 0 devuelve la primera que tenga siguiente", () => {
    const parts = [state("horns", null), state("head", nextOf("head", 0, 10)), state("bell", nextOf("bell", 0, 1000))];
    expect(closestPart(parts)?.part).toBe("head");
  });

  it.each([
    ["0 con avance 0", 0, 0],
    ["0 con avance", 5, 0],
    ["NaN", 5, NaN],
    ["infinita", 5, Infinity],
  ])("una meta %s no le gana a una válida, esté antes o después", (_name, current, target) => {
    const bad = state("horns", nextOf("horns", current, target));
    const good = state("head", nextOf("head", 1, 10));
    expect(closestPart([bad, good])?.part).toBe("head");
    expect(closestPart([good, { ...bad, part: "bell" }])?.part).toBe("head");
  });
});
