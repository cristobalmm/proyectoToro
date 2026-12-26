import { describe, expect, it } from "vitest";
import type { Achievements } from "@coach/core";
import { bullView, nextPieceView, stepLines } from "./bull-text";

const empty: Achievements = { earned: [], next: [], records: [], currentStreak: 0 };
const hours = { milestone: { kind: "hours", hours: 10 }, current: 0, target: 10, remaining: 10 } as const;
const streak = { milestone: { kind: "streak", weeks: 2 }, current: 1, target: 2, remaining: 1 } as const;

describe("bullView", () => {
  it("con el historial cortado no hay toro: no se puede afirmar su nivel", () => {
    expect(bullView(empty, true)).toBeNull();
  });
  it("al partir: silueta, dos piezas abiertas y las demás aparte", () => {
    const v = bullView({ ...empty, next: [streak, hours] }, false)!;
    expect(v.summary).toBe("Todavía es una silueta. Se arma con lo que registras.");
    expect(v.parts.map((p) => p.part)).toEqual(["horns", "head"]);
    expect(v.closest).toBe("horns");
    expect(v.locked).toBe("Otras piezas aparecen al registrar su deporte: antiparras (natación con distancia), cintillo (trote con distancia), cencerro (trekking con desnivel), pelota en el cuerno (tenis), bufanda (fútbol) y barra (gimnasio o peso corporal).");
  });
  it("niveles, próximo hito y ganados del más nuevo al más antiguo", () => {
    const v = bullView(
      {
        ...empty,
        earned: [
          { milestone: { kind: "distance", sportId: "swimming", km: 5 }, date: "2026-10-04" },
          { milestone: { kind: "distance", sportId: "swimming", km: 10 }, date: "2026-11-30" },
        ],
        next: [hours, { milestone: { kind: "distance", sportId: "swimming", km: 25 }, current: 20, target: 25, remaining: 5 }],
      },
      false,
    )!;
    expect(v.levels).toEqual({ horns: 0, head: 0, goggles: 2, headband: 0, bell: 0, ball: 0, scarf: 0, barbell: 0 });
    expect(v.summary).toBe("Llevas 2 logros. Cada uno le suma algo a tu toro.");
    const g = v.parts.find((p) => p.part === "goggles")!;
    expect(g.next).toEqual({ title: "25 km nadados", progress: "Llevas 20 km; te faltan 5 km.", ratio: 0.8 });
    expect(g.earned.map((e) => [e.title, e.date])).toEqual([["10 km nadados", "30 nov 2026"], ["5 km nadados", "4 oct 2026"]]);
    expect(v.closest).toBe("goggles");
  });
  it("sin ningún avance no dice que algo está más cerca", () => {
    expect(bullView({ ...empty, next: [hours] }, false)!.closestStarted).toBe(false);
    expect(bullView({ ...empty, next: [streak, hours] }, false)!.closestStarted).toBe(true);
  });
  it("una pieza completa se sigue viendo, sin próximo hito", () => {
    const earned = [1000, 5000, 10000, 25000, 50000].map((meters) => ({ milestone: { kind: "elevation" as const, meters }, date: "2026-11-30" }));
    const bell = bullView({ ...empty, earned }, false)!.parts.find((p) => p.part === "bell")!;
    expect([bell.level, bell.max, bell.next]).toEqual([5, 5, null]);
  });
});

describe("nextPieceView (Inicio)", () => {
  it("la pieza más avanzada, con lo que falta", () => {
    expect(nextPieceView({ ...empty, next: [streak, hours] }, true)).toMatchObject({
      part: "horns", name: "Cuernos", title: "2 semanas seguidas cumpliendo tu meta", progress: "Llevas 1 semana; te falta 1 semana.", ratio: 0.5,
    });
  });
  it("sin avance, o con el historial incompleto: nada", () => {
    expect(nextPieceView({ ...empty, next: [hours] }, true)).toBeNull();
    expect(nextPieceView({ ...empty, next: [streak, hours] }, false)).toBeNull();
  });
});

describe("stepLines", () => {
  it("una línea por pieza que subió, con su nivel", () => {
    const none = { horns: 0, head: 0, goggles: 0, headband: 0, bell: 0, ball: 0, scarf: 0, barbell: 0 };
    expect(stepLines({ before: none, after: { ...none, horns: 1, bell: 2 }, parts: ["horns", "bell"] })).toEqual(["Cuernos: nivel 1 de 6.", "Cencerro: nivel 2 de 5."]);
  });
});
