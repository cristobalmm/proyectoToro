import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { easeAfterHard } from "./ease";
import * as core from "./index";
import { validatePlanV2, type PlanContextV2 } from "./planner";
import type { Intensity, PlannedSession, PlanReason } from "./types";

// Semana: lunes 2026-12-07 … domingo 2026-12-13. "Hoy" = miércoles 2026-12-09.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const TODAY = D(2);
const FOCUS: PlanReason = { code: "focus", sportId: "swimming" };

const context = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON, fromDate: TODAY, availableDates: datesOfWeek(MON), ...extra,
});
const loggedHard = (date: string, sportId = "swimming") => context({ loggedIntensity: { [date]: { [sportId]: "hard" } } });
const session = (date: string, intensity: Intensity = "moderate", extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId: "swimming", durationMin: 45, intensity, status: "pending", ...extra,
});
const done = (date: string, intensity: Intensity = "moderate") => session(date, intensity, { status: "done" });
/** Exigente tal como la arma el motor. */
const quality = (date: string, extra: Partial<PlannedSession> = {}) =>
  session(date, "hard", { purpose: "quality", reasons: [FOCUS, { code: "hard" }], ...extra });

describe("easeAfterHard — el día después de una exigente", () => {
  it("baja a suave la de hoy si ayer registraste exigente, sin mutar y conservando propiedades extra", () => {
    const input = [session(D(6)), { ...quality(TODAY), sourceId: "abc" }, done(D(1)), session(D(4))];
    const before = structuredClone(input);
    const out = easeAfterHard(input, loggedHard(D(1)));
    const expected: unknown[] = structuredClone(before);
    expected[1] = { ...before[1]!, intensity: "easy", purpose: "recovery", reasons: [FOCUS, { code: "recovery" }] };
    expect(out).toEqual(expected);
    expect(input).toEqual(before);
  });

  it("una larga moderada pasa a suave, pero conserva la duración y la razón 'long'", () => {
    const long: PlanReason = { code: "long", typicalMin: 45, durationMin: 55 };
    const input = [done(D(1)), session(TODAY, "moderate", { durationMin: 55, purpose: "long", reasons: [FOCUS, { code: "moderate" }, long] })];
    expect(easeAfterHard(input, loggedHard(D(1)))?.[1]).toMatchObject({
      durationMin: 55, intensity: "easy", purpose: "recovery", reasons: [FOCUS, { code: "recovery" }, long],
    });
  });

  it("si la sesión no tiene razones, no se agregan", () => {
    const out = easeAfterHard([done(D(1)), session(TODAY)], loggedHard(D(1)));
    expect(out?.[1]).toMatchObject({ intensity: "easy", purpose: "recovery" });
    expect(out?.[1]?.reasons).toBeUndefined();
  });

  it("prevHardDate solo cuenta si es el domingo previo", () => {
    const ctx = (prevHardDate: string) => context({ fromDate: MON, prevHardDate });
    expect(easeAfterHard([session(MON)], ctx(D(-1)))?.[0]).toMatchObject({ intensity: "easy", purpose: "recovery" });
    expect(easeAfterHard([session(MON)], ctx(D(-2)))).toBeNull();
  });

  it.each<[string, PlannedSession]>([
    ["ya es suave", session(TODAY, "easy")],
    ["la editaste tú", session(TODAY, "hard", { editedByUser: true })],
    ["ya está hecha", done(TODAY)],
    ["está omitida", session(TODAY, "hard", { status: "skipped" })],
  ])("devuelve null si la sesión de hoy %s", (_name, today) => {
    expect(easeAfterHard([done(D(1)), today], loggedHard(D(1)))).toBeNull();
  });

  it("no toca una pendiente de un día que ya pasó", () => {
    expect(easeAfterHard([done(D(0)), session(D(1))], loggedHard(D(0)))).toBeNull();
  });
});

describe("easeAfterHard — cuota de exigentes", () => {
  it("baja a moderada la exigente que sobra porque una moderada se registró exigente", () => {
    const out = easeAfterHard([done(D(0)), quality(D(3)), session(D(5))], loggedHard(D(0)));
    expect(out).toEqual([
      done(D(0)),
      { ...quality(D(3)), intensity: "moderate", purpose: "base", reasons: [FOCUS, { code: "moderate" }] },
      session(D(5)),
    ]);
  });

  it("parte por la más próxima en fecha y se detiene al cumplir la cuota", () => {
    // 6 activas: máximo 2 exigentes; hay 3 contando la registrada.
    const input = [quality(D(4)), quality(TODAY), done(D(0)), session(D(3)), session(D(5)), session(D(6))];
    const out = easeAfterHard(input, loggedHard(D(0)));
    expect(out?.map((s) => s.intensity)).toEqual(["hard", "moderate", "moderate", "moderate", "moderate", "moderate"]);
  });

  it("si hace falta sigue con la siguiente; el resultado valida limpio y aplicarla de nuevo da null", () => {
    const ctx = loggedHard(D(0));
    const out = easeAfterHard([done(D(0)), quality(TODAY), quality(D(4)), session(D(6))], ctx);
    expect(out?.map((s) => s.intensity)).toEqual(["moderate", "moderate", "moderate", "moderate"]);
    expect(validatePlanV2(out!, ctx).ok).toBe(true);
    expect(easeAfterHard(out!, ctx)).toBeNull();
  });

  it("salta la exigente que editaste tú y baja la del motor", () => {
    const mine = session(TODAY, "hard", { editedByUser: true });
    const input = [done(D(0)), mine, session(D(3)), quality(D(4)), session(D(5)), session(D(6))];
    const out = easeAfterHard(input, loggedHard(D(0)));
    expect(out?.[1]).toEqual(mine);
    expect(out?.[3]).toMatchObject({ intensity: "moderate", purpose: "base" });
  });

  it("un día registrado exigente sin sesión hecha también activa la revisión de la cuota", () => {
    const out = easeAfterHard([quality(D(3)), session(D(5))], loggedHard(D(0), "tennis"));
    expect(out?.map((s) => s.intensity)).toEqual(["moderate", "moderate"]);
  });

  it("no toca nada si el exceso viene solo de una sesión omitida", () => {
    const input = [session(D(0), "moderate", { status: "skipped" }), done(D(1)), quality(D(4))];
    expect(easeAfterHard(input, context())).toBeNull();
    expect(easeAfterHard(input, context({ loggedIntensity: { [D(1)]: { swimming: "moderate" } } }))).toBeNull();
  });

  it("no toca nada si lo exigente registrado ya estaba planificado exigente", () => {
    expect(easeAfterHard([done(D(0), "hard"), quality(D(3)), session(D(5))], loggedHard(D(0)))).toBeNull();
  });
});

describe("easeAfterHard — bordes", () => {
  it("devuelve null con una semana vacía o sin nada registrado", () => {
    expect(easeAfterHard([], loggedHard(D(1)))).toBeNull();
    expect(easeAfterHard([done(D(1)), quality(D(3)), session(D(5))], context())).toBeNull();
  });

  it("devuelve null si el contexto es inválido (weekStart no es lunes)", () => {
    expect(easeAfterHard([done(D(1)), quality(TODAY)], { ...loggedHard(D(1)), weekStart: D(1) })).toBeNull();
  });

  it("se exporta desde el índice del paquete", () => {
    expect(core).toHaveProperty("easeAfterHard", easeAfterHard);
  });
});
