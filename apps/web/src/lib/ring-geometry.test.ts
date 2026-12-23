import { describe, expect, it } from "vitest";
import { RING_START, ringSegments } from "./ring-geometry";

describe("aro de la semana", () => {
  it("tiene un tramo por día de la meta y llena los días hechos, en orden", () => {
    expect(ringSegments(2, 4).map((s) => s.filled)).toEqual([true, true, false, false]);
  });
  it.each([1, 3, 7])("con meta %i, los tramos caben entre los dos lados del hocico", (target) => {
    const s = ringSegments(0, target);
    expect(s).toHaveLength(target);
    expect(s[0]!.start).toBe(RING_START);
    expect(s.at(-1)!.start + s.at(-1)!.sweep).toBeCloseTo(360 - RING_START);
    expect(s.every((x) => x.sweep > 0)).toBe(true);
  });
  it("con días extra sigue siendo un aro completo", () => {
    expect(ringSegments(5, 3).map((s) => s.filled)).toEqual([true, true, true]);
  });
  it("sin una meta de 1 a 7 días no hay aro", () => {
    expect(ringSegments(2, 0)).toEqual([]);
    expect(ringSegments(2, Number.NaN)).toEqual([]);
  });
});
