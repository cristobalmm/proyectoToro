import type { SessionLog } from "@coach/core";
import { describe, expect, it } from "vitest";
import { applyStatus } from "./apply-status";
import { buildTodayModel, canRelocateToday, consistencyNow, honestText, weekWithinReach, type PlanSessionRow } from "./today-model";

const WEEK = "2026-12-07";
const TODAY = "2026-12-09"; // miércoles
const row = (id: string, date: string, status: PlanSessionRow["status"]): PlanSessionRow => ({
  id, date, sportId: "swimming", durationMin: 45, intensity: "moderate", status,
});
const log = (date: string): SessionLog => ({ date, sportId: "swimming", durationMin: 45, source: "tap" });
const model = (sessions: PlanSessionRow[], history: SessionLog[], targetDays = 3) =>
  buildTodayModel({ weekStart: WEEK, today: TODAY, sessions, logs: history, history, sportNames: {}, targetDays });

describe("texto honesto de constancia", () => {
  it("primera semana a medias: explica la meta rebajada, y deja de hacerlo si la cambiaste (ADR 0029)", () => {
    const at = (startedOn: string, target: number) =>
      honestText(
        buildTodayModel({
          weekStart: WEEK, today: TODAY, sessions: [row("t", TODAY, "pending"), row("f", "2026-12-11", "pending")], logs: [], history: [],
          sportNames: {}, targetDays: 3, startedOn, weekTargets: { [WEEK]: target },
        }),
      );
    expect(at(TODAY, 2)).toBe(
      "Llevas 0 de 2 días. Te faltan 2 y quedan 2 días con sesión: tienes que cumplirlos todos. Partiste con la semana ya empezada, así que por esta semana tu meta es de 2 días, no de 3.",
    );
    expect(at(TODAY, 3)).not.toContain("Partiste");
    expect(at("2026-12-02", 3)).not.toContain("Partiste");
  });

  it("primera semana sin nada que planificar: dice cuándo parte el plan y no manda a revisar horarios (ADR 0044)", () => {
    const at = (startedOn: string, extra: { sessions?: PlanSessionRow[]; history?: SessionLog[] } = {}) =>
      buildTodayModel({
        weekStart: WEEK, today: "2026-12-12", sessions: extra.sessions ?? [], logs: extra.history ?? [], history: extra.history ?? [],
        sportNames: {}, targetDays: 3, startedOn, weekTargets: { [WEEK]: 1 },
      });
    expect(at("2026-12-12").startsOn).toBe("2026-12-14");
    expect(honestText(at("2026-12-12"))).toBe("¿Quieres partir antes? Toca un día desde hoy y agrega una sesión.");
    // Con una sesión, con algo registrado o si partiste otra semana, la frase es la de siempre.
    expect(at("2026-12-12", { sessions: [row("s", "2026-12-13", "pending")] }).startsOn).toBeNull();
    expect(at("2026-12-12", { history: [log("2026-12-12")] }).startsOn).toBeNull();
    expect(at("2026-12-02").startsOn).toBeNull();
    // Si quitaste días tú, la semana vacía es tu decisión.
    expect(buildTodayModel({ weekStart: WEEK, today: "2026-12-12", sessions: [], logs: [], history: [], sportNames: {}, targetDays: 3, startedOn: "2026-12-12", weekTargets: { [WEEK]: 0 } }).startsOn).toBeNull();
  });

  it("alcanzable: dice cuántos días faltan y si hay margen", () => {
    const m = model([row("a", "2026-12-07", "done"), row("t", TODAY, "pending"), row("f", "2026-12-11", "pending"), row("g", "2026-12-12", "pending")], [log("2026-12-07")]);
    expect(honestText(m)).toBe("Llevas 1 de 3 días. Te faltan 2 y quedan 3 días con sesión: basta con cumplir 2 días.");
    // Inicio ya muestra "1/3" en el aro (ADR 0041).
    expect(honestText(m, false)).toBe("Te faltan 2 y quedan 3 días con sesión: basta con cumplir 2 días.");
  });

  it("al registrar hoy (optimista), el texto y la constancia cambian juntos", () => {
    const m = model([row("a", "2026-12-07", "done"), row("t", TODAY, "pending"), row("f", "2026-12-11", "pending")], [log("2026-12-07")]);
    expect(honestText(m)).toBe("Llevas 1 de 3 días. Te faltan 2 y quedan 2 días con sesión: tienes que cumplirlos todos.");
    const after = applyStatus(m, { id: "t", status: "done" });
    expect(consistencyNow(after)).toMatchObject({ activeDays: 2, remainingDays: 1 });
    expect(honestText(after)).toBe("Llevas 2 de 3 días. Te falta 1 y queda 1 día con sesión: tienes que cumplirlo.");
  });

  it("no alcanzable: lo dice sin rodeos", () => {
    const m = model([row("t", TODAY, "pending")], [], 4);
    expect(honestText(m)).toBe("Llevas 0 de 4 días. Aunque cumplas todo lo planificado, llegas a 1 día: esta semana te faltarían 3 días.");
  });

  it("semana al alcance: no se ofrece subir la meta cuando esta ya no se cumple", () => {
    const m = model([row("a", "2026-12-07", "done"), row("t", TODAY, "pending"), row("f", "2026-12-11", "pending")], [log("2026-12-07")]);
    expect(weekWithinReach(m)).toBe(true);
    expect(weekWithinReach(applyStatus(m, { id: "t", status: "skipped" }))).toBe(false);
    expect(weekWithinReach(applyStatus(m, { id: "t", status: "done" }))).toBe(true);
  });

  it("'No pude' ofrece otro día solo si hay plan y quedan días en la semana", () => {
    const base = { weekStart: WEEK, logs: [], history: [], sportNames: {}, targetDays: 3 };
    const on = (today: string, planId: string | null) => buildTodayModel({ ...base, today, planId, sessions: [row("t", today, "pending")] });
    expect(canRelocateToday(on(TODAY, "p"))).toBe(true);
    expect(canRelocateToday(on(TODAY, null))).toBe(false);
    expect(canRelocateToday(on("2026-12-13", "p"))).toBe(false);
  });

  it("cumplida y extra", () => {
    const m = model([row("a", "2026-12-07", "done"), row("b", "2026-12-08", "done"), row("t", TODAY, "done")], [log("2026-12-07"), log("2026-12-08"), log(TODAY)]);
    expect(honestText(m)).toBe("Cumpliste tu semana: 3 de 3 días. Lo que sumes desde ahora es extra.");
    expect(honestText(m, false)).toBe("Cumpliste tu semana. Lo que sumes desde ahora es extra.");
  });

  it("racha: la semana en curso suma al cumplirse", () => {
    const prev = ["2026-11-30", "2026-12-01", "2026-12-02"].map(log);
    const m = model([row("a", "2026-12-07", "done"), row("b", "2026-12-08", "done"), row("t", TODAY, "pending")], [...prev, log("2026-12-07"), log("2026-12-08")]);
    expect(consistencyNow(m).streak).toBe(1);
    expect(consistencyNow(applyStatus(m, { id: "t", status: "done" })).streak).toBe(2);
  });
});

describe("texto honesto — revisión", () => {
  it("a mitad de semana sin días planificados no habla en pasado", () => {
    const m = model([row("a", "2026-12-07", "done")], [log("2026-12-07")]);
    expect(honestText(m)).toBe("Llevas 1 de 3 días y no te quedan días planificados: te faltan 2. Puedes sumar un día fuera del plan.");
    expect(honestText(m, false)).toBe("No te quedan días planificados: te faltan 2. Puedes sumar un día fuera del plan.");
  });

  it("el domingo sí habla en pasado", () => {
    const m = buildTodayModel({
      weekStart: WEEK, today: "2026-12-13", sportNames: {}, targetDays: 3,
      sessions: [row("a", "2026-12-07", "done")], logs: [log("2026-12-07")], history: [log("2026-12-07")],
    });
    expect(honestText(m)).toBe("Terminaste la semana con 1 de 3 días: te faltaron 2 días.");
    expect(honestText(m, false)).toBe("Terminó la semana y te faltaron 2 días.");
  });

  it("sin plan pero con días hechos, no dice 'no quedan sesiones'", () => {
    const m = model([], [log("2026-12-07")]);
    expect(honestText(m)).toBe("Llevas 1 de 3 días. Esta semana no hay sesiones planificadas: revisa tus horarios en Ajustes.");
    expect(honestText(m, false)).toBe("Esta semana no hay sesiones planificadas: revisa tus horarios en Ajustes.");
  });

  it("un registro de hoy fuera del plan cuenta el día de hoy", () => {
    const m = buildTodayModel({
      weekStart: WEEK, today: TODAY, sportNames: {}, targetDays: 3, todayOutsidePlan: true,
      sessions: [row("t", TODAY, "pending"), row("f", "2026-12-11", "pending")], logs: [log(TODAY)], history: [log(TODAY)],
    });
    expect(consistencyNow(m)).toMatchObject({ activeDays: 1, remainingDays: 1 });
  });
});
