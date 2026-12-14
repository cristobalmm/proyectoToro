import { describe, expect, it } from "vitest";
import type { CoachSession } from "./find-session";
import { describeChanges, proposePlanChange, type PlanEvaluation } from "./plan-proposal";
import type { PlanChangeProposal } from "./proposals";
import type { EditFlowResult } from "@/lib/plan/edit-flow";
import { REARRANGED_ON_EDIT, STALE } from "@/lib/plan/plan-messages";
import type { EditRequest } from "@/lib/plan/edit-request";

// Miércoles 16 de diciembre de 2026 (semana del 14 al 20).
const today = "2026-12-16";
const names = { swimming: "Natación", tennis: "Tenis", running: "Trote" };
const ID = { tennis: "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a61", swim: "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a62" };
const PLAN = "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a60";
const sessions: CoachSession[] = [
  { id: ID.tennis, date: "2026-12-18", sport_id: "tennis", alt_sport_id: null, status: "pending", duration_min: 60, intensity: "moderate" },
  { id: ID.swim, date: "2026-12-15", sport_id: "swimming", alt_sport_id: null, status: "done", duration_min: 45, intensity: "easy" },
];
const save = (rationale = "Editaste tu semana. Tu meta de esta semana: 3 días.", notices: string[] = []): EditFlowResult => ({
  kind: "save",
  notices,
  rpc: { expectedPlanId: PLAN, expectedStatuses: {}, sessions: [], targetDaysAdjust: 0, targetLoad: 0, rationale, warnings: [], acceptedRules: [] },
});

/** Prueba simulada: guarda lo que se pidió y devuelve el resultado dado. */
function stub(result: EditFlowResult, planId: string | null = PLAN) {
  const asked: EditRequest[] = [];
  const evaluate = async (req: EditRequest): Promise<PlanEvaluation> => {
    asked.push(req);
    return { planId, result };
  };
  return { asked, w: { today, sessions, names, evaluate } };
}

describe("proposePlanChange", () => {
  it("mover el tenis al sábado: pide el cambio con el id (sin que el modelo lo vea) y arma la tarjeta", async () => {
    const { asked, w } = stub(save());
    const r = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", newDate: "2026-12-19" }, w);
    expect(asked).toEqual([{ kind: "update", sessionId: ID.tennis, changes: { date: "2026-12-19" } }]);
    const p = r.proposal as PlanChangeProposal;
    expect(p).toMatchObject({ kind: "plan_change", planId: PLAN, date: "2026-12-18" });
    expect(p.title).toBe("Viernes 18 de diciembre: cambiar tenis");
    expect(p.detail).toBe("Queda: sábado 19 de diciembre · tenis · 60 min · moderada. Tu meta de esta semana: 3 días.");
    expect(JSON.stringify(r.forModel)).not.toContain(ID.tennis);
    expect(JSON.stringify(r.forModel)).toContain("NO está aplicado");
  });

  it("solo manda lo que cambia; si nada cambia, no hay tarjeta", async () => {
    const { asked, w } = stub(save());
    await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", durationMin: 60, intensity: "hard" }, w);
    expect(asked[0]).toEqual({ kind: "update", sessionId: ID.tennis, changes: { intensity: "hard" } });
    const same = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", newDate: "2026-12-18" }, w);
    expect(same.proposal).toBeUndefined();
  });

  it("si el motor reacomoda la semana, la tarjeta lo dice; los avisos van tal cual", async () => {
    const { w } = stub(save(`${REARRANGED_ON_EDIT} Tu meta de esta semana: 2 días.`, ["Ojo: el sábado tienes poco tiempo."]));
    const p = (await proposePlanChange({ action: "remove", date: "2026-12-18", sport: "tenis", mode: "relocate" }, w)).proposal as PlanChangeProposal;
    expect(p.title).toBe("Viernes 18 de diciembre: quitar tenis");
    expect(p.detail).toBe(
      "El motor la pasa a otro día de esta semana. Al aplicarlo, el motor reacomoda lo que queda de la semana desde hoy. Tu meta de esta semana: 2 días. Ojo: el sábado tienes poco tiempo.",
    );
  });

  it("reubicar cuando no cabe: no promete otro día", async () => {
    const { w } = stub(save(`${REARRANGED_ON_EDIT} Tu meta de esta semana: 3 días. Con los horarios que quedan esta semana no cabe 1 día de tu meta.`));
    const p = (await proposePlanChange({ action: "remove", date: "2026-12-18", sport: "tenis", mode: "relocate" }, w)).proposal as PlanChangeProposal;
    expect(p.detail).toMatch(/^Sale de ese día\./);
    expect(p.detail).toContain("no cabe 1 día");
    expect(p.detail).not.toContain("la pasa a otro día");
  });

  it("pedir la intensidad que ya tiene no es un cambio", async () => {
    const { asked, w } = stub(save());
    const r = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", intensity: "moderate" }, w);
    expect(r.proposal).toBeUndefined();
    expect(asked).toHaveLength(0);
  });

  it("si nombra el plan B, explica que el cambio es sobre la sesión principal", async () => {
    const withAlt = [{ ...sessions[0]!, alt_sport_id: "running", alt_duration_min: 30 }];
    const { asked, w } = stub(save());
    const r = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "trote", durationMin: 40 }, { ...w, sessions: withAlt });
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("plan B de la sesión de tenis");
    expect(asked).toHaveLength(0);
  });

  it("quitar sin decir cómo: pregunta (no elige por la persona)", async () => {
    const { asked, w } = stub(save());
    const r = await proposePlanChange({ action: "remove", date: "2026-12-18", sport: "tenis" }, w);
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("Pregúntale");
    expect(asked).toHaveLength(0);
  });

  it("agregar: hoy en adelante es extra; en un día pasado queda como hecha; sin minutos o intensidad, pregunta", async () => {
    const { asked, w } = stub(save());
    const future = (await proposePlanChange({ action: "add", date: "2026-12-19", sport: "trote", durationMin: 30, intensity: "easy" }, w)).proposal as PlanChangeProposal;
    expect(asked[0]).toEqual({ kind: "add", session: { date: "2026-12-19", sportId: "running", durationMin: 30, intensity: "easy" } });
    expect(future.title).toBe("Sábado 19 de diciembre: agregar trote");
    expect(future.detail).toContain("Es una sesión extra.");
    const past = (await proposePlanChange({ action: "add", date: "2026-12-14", sport: "natación", durationMin: 40, intensity: "moderate" }, w)).proposal as PlanChangeProposal;
    expect(past.title).toBe("Lunes 14 de diciembre: registrar natación fuera del plan");
    expect(past.detail).toContain("Queda como hecha.");
    const missing = await proposePlanChange({ action: "add", date: "2026-12-19", sport: "trote", durationMin: 30 }, w);
    expect(missing.proposal).toBeUndefined();
    expect(JSON.stringify(missing.forModel)).toContain("no los inventes");
  });

  it("advertencias del motor: sin tarjeta, con el riesgo, la alternativa y Editar", async () => {
    const confirm: EditFlowResult = {
      kind: "confirm",
      planId: PLAN,
      notices: [],
      warnings: [{ rule: "hard_back_to_back", message: "Dos sesiones exigentes en días seguidos.", alternative: { date: "2026-12-20" } }],
    };
    const { w } = stub(confirm);
    const r = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", intensity: "hard" }, w);
    expect(r.proposal).toBeUndefined();
    const text = JSON.stringify(r.forModel);
    expect(text).toContain("Dos sesiones exigentes en días seguidos.");
    expect(text).toContain("el domingo 20 de diciembre");
    expect(text).toContain("Editar");
  });

  it("errores del flujo: sin tarjeta; 'plan cambió' se dice para el chat", async () => {
    const bad = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", newDate: "2026-12-14" }, stub({ kind: "error", message: "Una sesión pasada no se puede mover a un día que no ha pasado, ni al revés." }).w);
    expect(bad.proposal).toBeUndefined();
    expect(JSON.stringify(bad.forModel)).toContain("Una sesión pasada");
    const stale = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", newDate: "2026-12-19" }, stub({ kind: "error", message: STALE }).w);
    expect(JSON.stringify(stale.forModel)).toContain("abra Inicio");
    expect(JSON.stringify(stale.forModel)).not.toContain("Cierra");
  });

  it("si la prueba falla (lectura), no hay tarjeta", async () => {
    const w = { today, sessions, names, evaluate: async (): Promise<PlanEvaluation> => Promise.reject(new Error("db")) };
    const r = await proposePlanChange({ action: "update", date: "2026-12-18", sport: "tenis", newDate: "2026-12-19" }, w);
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("No pude revisar");
  });

  it("valida antes de probar: fecha, acción, deporte desconocido, sesión que no está, minutos inválidos", async () => {
    const { asked, w } = stub(save());
    for (const args of [
      { action: "update", date: "viernes", sport: "tenis", newDate: "2026-12-19" },
      { action: "borrar", date: "2026-12-18", sport: "tenis" },
      { action: "update", date: "2026-12-18", sport: "tenis", newSport: "curling" },
      { action: "update", date: "2026-12-19", sport: "tenis", newDate: "2026-12-20" },
      { action: "update", date: "2026-12-18", sport: "tenis", durationMin: 0 },
      { action: "add", date: "2026-12-19", sport: "curling", durationMin: 30, intensity: "easy" },
    ]) {
      expect((await proposePlanChange(args, w)).proposal).toBeUndefined();
    }
    expect(asked).toHaveLength(0);
  });

  it("sin plan esta semana: no hay tarjeta", async () => {
    const r = await proposePlanChange({ action: "add", date: "2026-12-19", sport: "trote", durationMin: 30, intensity: "easy" }, stub(save(), null).w);
    expect(r.proposal).toBeUndefined();
  });
});

describe("describeChanges", () => {
  it("la alternativa del motor en palabras", () => {
    expect(describeChanges({ date: "2026-12-20", durationMin: 50, intensity: "easy" }, (id) => id)).toBe("el domingo 20 de diciembre, 50 min, suave");
  });
});

describe("proposePlanChange con el flujo real de Editar (planEdit)", async () => {
  const { addDays, datesOfWeek } = await import("@coach/core");
  const { planEdit } = await import("@/lib/plan/edit-flow");
  // Semana del lunes 7 al domingo 13 de diciembre de 2026; hoy miércoles 9. Hoy hiciste una exigente.
  const MON = "2026-12-07";
  const D = (i: number) => addDays(MON, i);
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const P = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const stored = [
    { sourceId: id(1), date: D(0), sportId: "swimming", durationMin: 45, intensity: "moderate" as const, status: "done" as const },
    { sourceId: id(2), date: D(2), sportId: "swimming", durationMin: 45, intensity: "hard" as const, status: "done" as const },
    { sourceId: id(3), date: D(6), sportId: "swimming", durationMin: 45, intensity: "moderate" as const, status: "pending" as const },
  ];
  const real = {
    today: D(2),
    sessions: stored.map((s) => ({ id: s.sourceId, date: s.date, sport_id: s.sportId, alt_sport_id: null, status: s.status, duration_min: s.durationMin, intensity: s.intensity })),
    names,
    evaluate: async (req: EditRequest): Promise<PlanEvaluation> => ({
      planId: P,
      result: planEdit(
        {
          today: D(2),
          weekStart: MON,
          planId: P,
          currentSessions: stored,
          baseTargetDays: 3,
          targetDaysAdjust: 0,
          sports: [{ sportId: "swimming", typicalDurationMin: 45 }, { sportId: "tennis", typicalDurationMin: 60 }],
          focusSportId: "swimming",
          calendar: { availableDates: datesOfWeek(MON) },
          logs: [
            { date: D(0), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(1), tap: true },
            { date: D(2), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(2), tap: true },
          ],
          prevWeekSessions: [],
        },
        req,
        [],
        P,
      ),
    }),
  };

  it("un cambio sin riesgo: tarjeta, con el plan probado", async () => {
    const r = await proposePlanChange({ action: "update", date: D(6), sport: "natación", durationMin: 30 }, real);
    expect(r.proposal).toMatchObject({ kind: "plan_change", planId: P });
    expect((r.proposal as PlanChangeProposal).detail).toContain("Queda: domingo 13 de diciembre · natación · 30 min · moderada.");
  });

  it("una exigente pegada a la de hoy: el motor advierte y NO hay tarjeta", async () => {
    const r = await proposePlanChange({ action: "update", date: D(6), sport: "natación", newDate: D(3), intensity: "hard" }, real);
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("advertencias del motor");
  });
});
