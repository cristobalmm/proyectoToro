import { describe, expect, it } from "vitest";
import type { SessionLog } from "@coach/core";
import { buildPreviousWeek, previousWeekText, unmarkedOf, weekPartOf } from "./previous-week";
import { buildTodayModel, type PlanSessionRow } from "./today-model";

// Lunes 21 de diciembre de 2026; la semana anterior va del 14 al 20.
const today = "2026-12-21";
const S = (id: string, date: string, status: PlanSessionRow["status"] = "pending", sportId = "tennis"): PlanSessionRow => ({
  id, date, sportId, durationMin: 60, intensity: "moderate", status,
});
const history: SessionLog[] = [{ date: "2026-12-15", sportId: "swimming", durationMin: 45, source: "tap" }];
const base = { today, logs: [], history, sportNames: { tennis: "Tenis", swimming: "Natación" }, targetDays: 3 };
const prevSessions = [S("a", "2026-12-15", "done", "swimming"), S("b", "2026-12-17", "skipped"), S("c", "2026-12-20")];
const previousWeek = buildPreviousWeek({ ...base, weekStart: "2026-12-14", sessions: prevSessions, planId: "p0" })!;
const model = buildTodayModel({ ...base, weekStart: today, sessions: [S("d", today)], planId: "p1", previousWeek });

describe("la semana anterior en Inicio (ADR 0035)", () => {
  it("separa lo hecho, lo no hecho y lo que quedó sin marcar; ningún día se puede ajustar", () => {
    expect(previousWeek.days.map((d) => d.status)).toEqual(["rest", "done", "rest", "missed", "rest", "rest", "unmarked"]);
    expect(previousWeek.days.some((d) => d.editable || d.isToday)).toBe(false);
    expect(previousWeek.cards.a).toBeDefined();
    // El aro es de la semana en curso: una tarjeta de la anterior no lo mueve.
    expect(previousWeek.cards.a!.week).toBeUndefined();
  });

  it("cuenta la semana completa contra su propia meta", () => {
    expect(previousWeek.summary).toBe("La semana pasada quedó en 1 de 3 días.");
    const own = buildPreviousWeek({ ...base, weekStart: "2026-12-14", sessions: prevSessions, planId: "p0", weekTargets: { "2026-12-14": 1 } })!;
    expect(own.weekTargetDays).toBe(1);
    expect(own.summary).toBe("Cumpliste la semana pasada: 1 de 1 día.");
    expect(previousWeekText(2, 0)).toBe("La semana pasada quedó con 2 días de entrenamiento.");
  });

  it("sin plan esa semana no hay nada que corregir", () => {
    expect(buildPreviousWeek({ ...base, weekStart: "2026-12-14", sessions: [], planId: null })).toBeNull();
  });

  it("cada día sabe de qué plan es", () => {
    expect(weekPartOf(model, "2026-12-20").planId).toBe("p0");
    expect(weekPartOf(model, today).planId).toBe("p1");
    expect(weekPartOf({ ...model, previousWeek: null }, "2026-12-20").planId).toBe("p1");
  });

  it("pregunta por lo que quedó sin marcar en las dos semanas, lo más reciente primero; lo de hoy no", () => {
    expect(unmarkedOf(model).map((s) => s.id)).toEqual(["c"]);
    const wednesday = buildTodayModel({ ...base, today: "2026-12-23", weekStart: today, sessions: [S("d", today), S("e", "2026-12-23")], planId: "p1", previousWeek });
    expect(unmarkedOf(wednesday).map((s) => s.id)).toEqual(["d", "c"]);
  });

  it("el cierre del lunes avisa que queda algo sin marcar, y deja de hacerlo al responder (ADR 0039)", () => {
    expect(model.recap!.title).toBe("Llevas 1 de 3 días");
    expect(model.recap!.lead).toContain("Queda 1 sesión sin marcar");
    const sessions = prevSessions.map((s) => (s.id === "c" ? { ...s, status: "skipped" as const } : s));
    const answered = buildPreviousWeek({ ...base, weekStart: "2026-12-14", sessions, planId: "p0" })!;
    const closed = buildTodayModel({ ...base, weekStart: today, sessions: [S("d", today)], planId: "p1", previousWeek: answered });
    expect(closed.recap!.title).toBe("Entrenaste 1 de 3 días");
  });

  it("si no se pudo leer la semana pasada, el lunes no hay cierre", () => {
    const input = { ...base, weekStart: today, sessions: [S("d", today)], planId: "p1", previousWeek: null };
    expect(buildTodayModel({ ...input, previousWeekFailed: true }).recap).toBeNull();
    expect(buildTodayModel(input).recap).not.toBeNull();
  });
});
