import { describe, expect, it } from "vitest";
import { applyStatus } from "./apply-status";
import { buildTodayModel, type PlanSessionRow } from "./today-model";

const WEEK = "2026-12-07";
const TODAY = "2026-12-09";
const row = (id: string, sportId: string, durationMin: number, status: PlanSessionRow["status"]): PlanSessionRow => ({
  id, date: TODAY, sportId, durationMin, intensity: "moderate", status,
});
const model = (sessions: PlanSessionRow[], loggedBySession = {}, logs = []) =>
  buildTodayModel({ weekStart: WEEK, today: TODAY, goal: 150, sessions, logs, sportNames: { swimming: "Natación" }, loggedBySession });

describe("applyStatus (minutos de la semana al registrar)", () => {
  it("registrar con una duración distinta a la planificada suma lo registrado", () => {
    const m = applyStatus(model([row("s1", "swimming", 45, "pending")]), { id: "s1", status: "done", logged: { durationMin: 40, distanceM: 1500 } });
    expect(m.minutes).toBe(40);
    expect(m.todaySessions[0]!.logged).toEqual({ durationMin: 40, distanceM: 1500 });
  });

  it("editar de 45 a 60 suma 15", () => {
    const base = model([row("s1", "swimming", 45, "done")], { s1: { durationMin: 45 } }, [
      { date: TODAY, sportId: "swimming", durationMin: 45, source: "tap" },
    ] as never);
    expect(base.minutes).toBe(45);
    expect(applyStatus(base, { id: "s1", status: "done", logged: { durationMin: 60 } }).minutes).toBe(60);
  });

  it("deshacer resta lo registrado, no lo planificado", () => {
    const base = model([row("s1", "swimming", 45, "done")], { s1: { durationMin: 30 } }, [
      { date: TODAY, sportId: "swimming", durationMin: 30, source: "tap" },
    ] as never);
    const m = applyStatus(base, { id: "s1", status: "pending" });
    expect(m.minutes).toBe(0);
    expect(m.todaySessions[0]!.logged).toBeUndefined();
  });

  it("quitar la distancia al editar la borra (no queda la anterior)", () => {
    const base = model([row("s1", "swimming", 45, "done")], { s1: { durationMin: 45, distanceM: 1500 } });
    const m = applyStatus(base, { id: "s1", status: "done", logged: { durationMin: 45, distanceM: null, intensity: "easy" } });
    expect(m.todaySessions[0]!.logged).toEqual({ durationMin: 45, distanceM: null, intensity: "easy" });
  });
});

describe("buildTodayModel con detalles registrados", () => {
  it("solo muestra lo registrado en sesiones hechas", () => {
    const m = model([row("s1", "swimming", 45, "done"), row("s2", "swimming", 30, "pending")], {
      s1: { durationMin: 40, distanceM: 1500 },
      s2: { durationMin: 30 },
    });
    expect(m.todaySessions.map((s) => s.logged)).toEqual([{ durationMin: 40, distanceM: 1500 }, undefined]);
    expect(m.todaySessions[0]!.sportName).toBe("Natación");
  });
});
