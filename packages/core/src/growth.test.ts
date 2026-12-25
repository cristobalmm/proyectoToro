import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { alternativeFor } from "./edit";
import { FIXED_DURATION_SPORTS, LOW_IMPACT_SPORTS, generatePlanV2, recentMaxBySport, roundedSpikeCap, spikeCap, validatePlanV2 } from "./planner";
import type { PlanContextV2 } from "./planner";
import { progressionSuggestion, type LastProgression } from "./progression";
import type { PlannedSession, SessionLog } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const ctx = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON, fromDate: MON, availableDates: datesOfWeek(MON), ...extra,
});
const pending = (sportId: string, durationMin: number): PlannedSession => ({
  date: MON, sportId, durationMin, intensity: "moderate", status: "pending",
});
const codes = (s: PlannedSession) => (s.reasons ?? []).map((r) => r.code);
/** `n` semanas cumplidas (3 días cada una) justo antes de MON. */
const metWeeks = (sportId: string, n = 3, days = 3): SessionLog[] =>
  Array.from({ length: n }, (_, w) =>
    Array.from({ length: days }, (_, i): SessionLog => ({ date: addDays(MON, -7 * (w + 1) + i), sportId, durationMin: 45, source: "manual" })),
  ).flat();

describe("deportes de duración fija", () => {
  it("son tenis y fútbol", () => {
    expect(FIXED_DURATION_SPORTS).toEqual(["tennis", "football"]);
  });

  it.each(["tennis", "football"])("con foco %s nunca hay sesión larga ni más larga que la típica, sea cual sea el máximo reciente", (focus) => {
    const sports = [{ sportId: focus, typicalDurationMin: 90 }, { sportId: "running", typicalDurationMin: 40 }];
    for (let max = 30; max <= 180; max++) {
      for (const targetDays of [2, 3, 4, 5]) {
        const { sessions } = generatePlanV2({ targetDays, sports, focusSportId: focus, context: ctx({ recentMaxMin: { [focus]: max } }) });
        const own = sessions.filter((s) => s.sportId === focus);
        expect(own.length).toBeGreaterThan(0);
        for (const s of own) {
          const at = `máximo ${max}, meta ${targetDays}, ${s.date}`;
          expect(s.purpose, at).not.toBe("long");
          expect(s.durationMin, at).toBeLessThanOrEqual(90);
          expect(codes(s), at).not.toContain("long");
          expect(codes(s), at).not.toContain("stretch");
        }
      }
    }
  });
});

describe("progressionSuggestion con foco de duración fija", () => {
  const base = { today: MON, targetDays: 3, typicalBySport: { tennis: 60, football: 90 } };

  it.each(["tennis", "football"])("con foco %s sugiere subir días, no minutos", (focusSportId) => {
    const r = progressionSuggestion({ ...base, focusSportId, logs: metWeeks(focusSportId), recentMaxMin: { [focusSportId]: 180 } });
    expect(r).toEqual({ direction: "up", change: "days", from: 3, to: 4, weeks: 3 });
  });

  it("con 5 días no sugiere nada", () => {
    expect(progressionSuggestion({ ...base, targetDays: 5, focusSportId: "tennis", logs: metWeeks("tennis", 3, 5) })).toBeNull();
  });

  it("volver atrás los minutos subidos antes sigue funcionando", () => {
    const last: LastProgression = { direction: "up", change: "minutes", sportId: "tennis", from: 55, to: 60, at: addDays(MON, -21) };
    const r = progressionSuggestion({ ...base, focusSportId: "tennis", logs: [], last });
    expect(r).toEqual({ direction: "down", change: "minutes", sportId: "tennis", from: 60, to: 55, weeks: 2 });
  });
});

describe("tope por sesión según el deporte", () => {
  it("los deportes sin impacto son natación, gimnasio y peso corporal", () => {
    expect(LOW_IMPACT_SPORTS).toEqual(["swimming", "gym", "bodyweight"]);
  });

  it("sin impacto: sube al menos 5 minutos desde un máximo de 10", () => {
    for (const sp of ["swimming", "gym", "bodyweight"]) {
      const got = [10, 30, 45, 50, 60, 100].map((m) => spikeCap(m, sp));
      expect(got, sp).toEqual([15, 35, 50, 55, 66, 110]);
    }
  });

  it("con un máximo menor a 10 no hay mínimo de 5 minutos", () => {
    expect(spikeCap(9, "swimming")).toBe(9);
    expect(spikeCap(5, "gym")).toBe(5);
  });

  it("con impacto, o sin decir el deporte, el tope sigue siendo +10%", () => {
    for (const sp of [undefined, "running", "hiking", "tennis", "football"]) {
      expect([30, 45, 60].map((m) => spikeCap(m, sp)), String(sp)).toEqual([33, 49, 66]);
    }
  });

  it("sin historial no hay tope, tampoco en natación", () => {
    expect(spikeCap(undefined, "swimming")).toBe(Number.POSITIVE_INFINITY);
    expect(roundedSpikeCap(undefined, "swimming")).toBe(Number.POSITIVE_INFINITY);
  });

  it("el tope redondeado usa el mismo criterio por deporte", () => {
    expect(roundedSpikeCap(45, "swimming")).toBe(50);
    expect(roundedSpikeCap(42, "swimming")).toBe(45);
    expect(roundedSpikeCap(45, "running")).toBe(45);
    expect(roundedSpikeCap(45)).toBe(45);
  });

  it("la validación acepta natación hasta 50 y trote hasta 49 con máximo 45", () => {
    const context = ctx({ recentMaxMin: { swimming: 45, running: 45 } });
    const rules = (sp: string, min: number) => validatePlanV2([pending(sp, min)], context).warnings.map((w) => w.rule);
    expect(rules("swimming", 50)).toEqual([]);
    expect(rules("swimming", 51)).toEqual(["session_spike"]);
    expect(rules("running", 49)).toEqual([]);
    expect(rules("running", 50)).toEqual(["session_spike"]);
  });

  it("la alternativa a un salto en natación ofrece el tope de natación", () => {
    const context = ctx({ recentMaxMin: { swimming: 45 } });
    const sessions = [pending("swimming", 70)];
    const w = validatePlanV2(sessions, context).warnings.find((x) => x.rule === "session_spike")!;
    expect(alternativeFor(w, sessions, context, 0)).toEqual({ durationMin: 50 });
  });
});

describe("crecer desde 45 minutos", () => {
  const plan = (sportId: string) => {
    const context = ctx({ recentMaxMin: { [sportId]: 45 } });
    const { sessions } = generatePlanV2({ targetDays: 3, sports: [{ sportId, typicalDurationMin: 45 }], focusSportId: sportId, context });
    return { sessions, check: validatePlanV2(sessions, context) };
  };

  it("nadando, el plan trae una larga de 50 que valida limpio", () => {
    const { sessions, check } = plan("swimming");
    expect(sessions.filter((s) => s.purpose === "long").map((s) => s.durationMin)).toEqual([50]);
    expect(sessions.flatMap(codes)).not.toContain("stretch");
    expect(check.ok).toBe(true);
  });

  it("trotando, sigue sin larga y la razón dice que puedes llegar a 49", () => {
    const { sessions, check } = plan("running");
    expect(sessions.map((s) => s.durationMin)).toEqual([45, 45, 45]);
    expect(sessions.flatMap((s) => s.reasons ?? [])).toContainEqual({ code: "stretch", recentMaxMin: 45, maxMin: 49 });
    expect(check.ok).toBe(true);
  });

  it("la progresión sugiere minutos nadando y días trotando", () => {
    const suggest = (sp: string) =>
      progressionSuggestion({ today: MON, targetDays: 3, focusSportId: sp, typicalBySport: { [sp]: 45 }, recentMaxMin: { [sp]: 45 }, logs: metWeeks(sp) });
    expect(suggest("swimming")).toEqual({ direction: "up", change: "minutes", sportId: "swimming", from: 45, to: 50, weeks: 3 });
    expect(suggest("running")).toEqual({ direction: "up", change: "days", from: 3, to: 4, weeks: 3 });
  });

  it("16 semanas nadando justo lo planificado: la más larga crece y nunca pasa el tope", () => {
    let typical = 45;
    let targetDays = 3;
    let last: LastProgression | null = null;
    const logs = metWeeks("swimming", 1);
    const longest: number[] = [];
    for (let w = 0; w < 16; w++) {
      const today = addDays(MON, 7 * w);
      const recentMaxMin = recentMaxBySport(logs, today);
      const s = progressionSuggestion({ logs, today, targetDays, focusSportId: "swimming", typicalBySport: { swimming: typical }, recentMaxMin, last });
      if (s?.direction === "up") {
        if (s.change === "minutes") typical = s.to;
        else targetDays = s.to;
        last = { ...s, direction: "up", at: today };
      }
      const context = ctx({ weekStart: today, fromDate: today, availableDates: datesOfWeek(today), recentMaxMin });
      const { sessions } = generatePlanV2({ targetDays, sports: [{ sportId: "swimming", typicalDurationMin: typical }], focusSportId: "swimming", context });
      expect(validatePlanV2(sessions, context).ok, `semana ${w + 1}`).toBe(true);
      const max = Math.max(...sessions.map((x) => x.durationMin));
      expect(max, `semana ${w + 1}`).toBeLessThanOrEqual(spikeCap(recentMaxMin.swimming, "swimming"));
      longest.push(max);
      logs.push(...sessions.map((x): SessionLog => ({ date: x.date, sportId: x.sportId, durationMin: x.durationMin, source: "manual" })));
    }
    expect(longest.at(-1)!).toBeGreaterThan(45);
    expect(typical).toBeGreaterThan(45);
  });
});
