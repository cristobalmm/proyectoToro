import { describe, expect, it } from "vitest";
import type { SessionLog } from "@coach/core";
import { buildTodayModel, type PlanSessionRow } from "./today-model";

// Semana: lunes 7 … domingo 13 de diciembre de 2026. Hoy: miércoles 9.
const WEEK = "2026-12-07";
const TODAY = "2026-12-09";
const row = (id: string, date: string, status: PlanSessionRow["status"], extra: Partial<PlanSessionRow> = {}): PlanSessionRow => ({
  id, date, sportId: "swimming", durationMin: 45, intensity: "moderate", status, ...extra,
});
const model = (opts: { weightKg?: number | null; logged?: Record<string, { durationMin: number; distanceM?: number | null; intensity?: "easy" | "moderate" | "hard" | null }> }) =>
  buildTodayModel({
    weekStart: WEEK,
    today: TODAY,
    sessions: [row("a", "2026-12-07", "done"), row("b", "2026-12-09", "pending"), row("c", "2026-12-08", "skipped")],
    logs: [] as SessionLog[],
    sportNames: { swimming: "Natación" },
    loggedBySession: opts.logged,
    weightKg: opts.weightKg,
    targetDays: 3,
  });

describe("tarjetas de las sesiones hechas (fase 3a-6)", () => {
  it("solo las sesiones hechas tienen tarjeta", () => {
    expect(Object.keys(model({ weightKg: 70 }).cards)).toEqual(["a"]);
  });

  it("usa lo registrado (duración, distancia, intensidad) y no lo planificado", () => {
    const m = model({ weightKg: 70, logged: { a: { durationMin: 30, distanceM: 1500, intensity: "hard" } } });
    expect(m.cards.a?.title).toBe("Natación: 30 min, 1.500 m");
    expect(m.cards.a?.pace).toBe("Ritmo: 2:00 /100 m");
    expect(m.cards.a?.energy?.note).toMatch(/velocidad/);
  });

  it("sin intensidad registrada no usa la planificada: dice que usó moderada", () => {
    const m = model({ weightKg: 70, logged: { a: { durationMin: 45 } } });
    expect(m.cards.a?.energy?.note).toMatch(/no registraste intensidad/);
  });

  it("sin peso invita a registrarlo", () => {
    expect(model({ weightKg: null }).cards.a?.energy).toMatchObject({ addWeight: true });
  });

  it("el peso nunca va en lo que se envía al navegador", () => {
    const json = JSON.stringify(model({ weightKg: 73.4 }));
    expect(json).not.toMatch(/weightKg/);
    expect(json).not.toContain("73.4");
    expect(json).not.toContain("73,4");
  });
});
