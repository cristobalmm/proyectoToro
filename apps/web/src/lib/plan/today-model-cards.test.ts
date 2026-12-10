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

describe("nombre del trekking (ADR 0020)", () => {
  const hikeLog = (date: string, durationMin: number, routeName: string): SessionLog => ({
    date, sportId: "hiking", durationMin, routeName, source: "tap",
  });
  const routeLogs = [hikeLog("2026-11-01", 150, "Cerro Manquehue"), hikeLog("2026-11-20", 142, "cerro manquehue"), hikeLog("2026-10-01", 300, "La Campana")];
  const m = buildTodayModel({
    weekStart: WEEK,
    today: TODAY,
    sessions: [row("h", "2026-12-08", "done", { sportId: "hiking", durationMin: 120 })],
    logs: [] as SessionLog[],
    sportNames: { hiking: "Trekking" },
    loggedBySession: { h: { durationMin: 130, routeName: "Cerro Manquehue" } },
    routeLogs,
    targetDays: 3,
  });

  it("la tarjeta compara con tus salidas anteriores al mismo cerro", () => {
    expect(m.cards.h?.route?.text).toBe("12 min menos que tu mejor vez (2 h 22 min, de 2 salidas).");
  });
  it("sugerencias: un nombre por cerro, con la forma más reciente, el más reciente primero", () => {
    expect(m.routeSuggestions).toEqual(["cerro manquehue", "La Campana"]);
  });
  it("sin routeLogs no hay sugerencias", () => {
    expect(model({ weightKg: 70 }).routeSuggestions).toEqual([]);
  });
});

describe("routeSuggestions", () => {
  it("máximo 20 cerros, del más reciente al más antiguo", async () => {
    const { routeSuggestions } = await import("./today-model");
    const logs: SessionLog[] = Array.from({ length: 25 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, "0")}`, sportId: "hiking", durationMin: 60, routeName: `Cerro ${i + 1}`, source: "tap",
    }));
    const s = routeSuggestions(logs);
    expect(s).toHaveLength(20);
    expect(s[0]).toBe("Cerro 25");
  });
});

describe("¿Por qué esta sesión? (ADR 0021)", () => {
  const build = (extra: Partial<PlanSessionRow>) =>
    buildTodayModel({
      weekStart: WEEK,
      today: TODAY,
      sessions: [{ ...row("w", "2026-12-10", "pending", { sportId: "tennis" }), ...extra }],
      logs: [] as SessionLog[],
      sportNames: { tennis: "Tenis" },
      targetDays: 3,
    }).sessionsByDay["2026-12-10"]![0]!.why;

  it("con razones: las traduce", () => {
    expect(build({ reasons: [{ code: "rotation", sportId: "tennis" }] })).toEqual(["Turno de tenis: tus otros deportes se van turnando."]);
  });
  it("sin razones: dice que el plan es anterior, no inventa", () => {
    expect(build({})[0]).toContain("plan anterior a las explicaciones");
  });
});

describe("fútbol con plan B en Hoy (ADR 0021)", () => {
  const m = buildTodayModel({
    weekStart: WEEK,
    today: TODAY,
    sessions: [
      { ...row("f", "2026-12-08", "done", { sportId: "football", durationMin: 90 }), alt: { sportId: "running", durationMin: 40 } },
      { ...row("g", "2026-12-10", "pending", { sportId: "football", durationMin: 90 }), alt: { sportId: "running", durationMin: 40 } },
    ],
    logs: [] as SessionLog[],
    sportNames: { football: "Fútbol", running: "Trote" },
    loggedBySession: { f: { sportId: "running", durationMin: 42, distanceM: 7000 } },
    targetDays: 3,
  });

  it("hecha con el plan B: título, deporte hecho y tarjeta del trote", () => {
    const f = m.sessionsByDay["2026-12-08"]![0]!;
    expect(f).toMatchObject({ title: "Trote, 42 min", doneSportId: "running", planBLine: "Hiciste el plan B: cuenta igual." });
    expect(m.cards.f?.title).toMatch(/^Trote/);
  });
  it("pendiente: el plan B en su línea y en la próxima sesión", () => {
    expect(m.sessionsByDay["2026-12-10"]![0]!.planBLine).toBe("Plan B: trote, 40 min");
  });
});
