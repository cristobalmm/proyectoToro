import { describe, expect, it } from "vitest";
import { platesLoaded, pointAlong, segmentsProgress } from "./progress-geometry";

describe("segmentsProgress", () => {
  it("reparte el avance en orden según el largo", () => {
    expect(segmentsProgress([100, 300], 0)).toEqual([0, 0]);
    expect(segmentsProgress([100, 300], 0.125)).toEqual([50, 0]);
    const half = segmentsProgress([100, 300], 0.5);
    expect(half[0]).toBe(100);
    expect(half[1]).toBeCloseTo(100 / 3);
    expect(segmentsProgress([100, 300], 1)).toEqual([100, 100]);
  });
  it("fuera de rango o NaN se acota", () => {
    expect(segmentsProgress([10, 10], 2)).toEqual([100, 100]);
    expect(segmentsProgress([10, 10], -1)).toEqual([0, 0]);
    expect(segmentsProgress([10, 10], Number.NaN)).toEqual([0, 0]);
  });
});

describe("pointAlong", () => {
  const path = [
    [0, 0],
    [30, 40], // 50 de largo
    [30, 90], // 50 de largo
  ] as const;
  it("inicio, mitad y final", () => {
    expect(pointAlong(path, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAlong(path, 0.5)).toEqual({ x: 30, y: 40 });
    expect(pointAlong(path, 0.75)).toEqual({ x: 30, y: 65 });
    expect(pointAlong(path, 1)).toEqual({ x: 30, y: 90 });
  });
  it("se acota y aguanta casos vacíos", () => {
    expect(pointAlong(path, 3)).toEqual({ x: 30, y: 90 });
    expect(pointAlong([], 0.5)).toEqual({ x: 0, y: 0 });
    expect(pointAlong([[5, 5]], 0.5)).toEqual({ x: 5, y: 5 });
  });
});

describe("platesLoaded", () => {
  it("solo discos completos", () => {
    expect(platesLoaded(0, 5)).toBe(0);
    expect(platesLoaded(0.19, 5)).toBe(0);
    expect(platesLoaded(0.2, 5)).toBe(1);
    expect(platesLoaded(0.6, 5)).toBe(3);
    expect(platesLoaded(0.99, 5)).toBe(4);
    expect(platesLoaded(1, 5)).toBe(5);
    expect(platesLoaded(1.4, 5)).toBe(5);
  });
});
