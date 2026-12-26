import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "@coach/core";
import { enginePendingDates, GOAL_COVERED, keptOnReplan, NO_OTHER_DAY, pendingDaysNotice, planEdit, pruneNeighborReasons, REARRANGED_ON_EDIT, releasedNote, showsPlanNote, STALE, type EditFlowState, type StoredSession } from "./edit-flow";

// Semana: lunes 7 … domingo 13 de diciembre de 2026. Hoy: miércoles 9.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i);
const TODAY = D(2);
const PLAN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const s = (n: number, date: string, extra: Partial<StoredSession> = {}): StoredSession => ({
  sourceId: id(n), date, sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending", purpose: "base", ...extra,
});

/** Lunes hecho, viernes exigente (motor), domingo moderada. Meta 3 días. */
const state = (extra: Partial<EditFlowState> = {}): EditFlowState => ({
  today: TODAY,
  weekStart: MON,
  planId: PLAN,
  currentSessions: [
    s(1, D(0), { status: "done" }),
    s(2, D(4), { intensity: "hard", purpose: "quality" }),
    s(3, D(6)),
  ],
  baseTargetDays: 3,
  targetDaysAdjust: 0,
  sports: [{ sportId: "swimming", typicalDurationMin: 45 }, { sportId: "tennis", typicalDurationMin: 60 }],
  focusSportId: "swimming",
  calendar: { availableDates: datesOfWeek(MON) },
  logs: [{ date: D(0), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(1), tap: true }],
  prevWeekSessions: [],
  ...extra,
});

const save = (r: ReturnType<typeof planEdit>) => {
  if (r.kind !== "save") throw new Error(`se esperaba save, llegó ${r.kind}: ${"message" in r ? r.message : ""}`);
  return r;
};

describe("keptOnReplan", () => {
  it("conserva lo pasado, lo resuelto y lo tuyo; lo pendiente del motor desde hoy se rehace", () => {
    expect(keptOnReplan(s(1, D(1)), TODAY)).toBe(true);
    expect(keptOnReplan(s(1, D(4), { status: "skipped" }), TODAY)).toBe(true);
    expect(keptOnReplan(s(1, D(4), { editedByUser: true }), TODAY)).toBe(true);
    expect(keptOnReplan(s(1, D(4)), TODAY)).toBe(false);
    expect(keptOnReplan(s(1, TODAY), TODAY)).toBe(false);
  });
});

describe("planEdit — guardar", () => {
  it("cambiar la duración de una sesión futura: se guarda tuya, sin mover las demás", () => {
    const r = save(planEdit(state(), { kind: "update", sessionId: id(3), changes: { durationMin: 30 } }, [], PLAN));
    expect(r.rpc.sessions).toHaveLength(3);
    expect(r.rpc.sessions[2]).toEqual({ sourceId: id(3), date: D(6), sportId: "swimming", durationMin: 30, intensity: "moderate", status: "pending", editedByUser: true });
    expect(r.rpc.sessions[1]).toMatchObject({ sourceId: id(2), purpose: "quality" });
    expect(r.rpc.targetDaysAdjust).toBe(0);
    expect(r.rpc.warnings).toEqual([]);
    expect(r.rpc.rationale).toMatch(/^Editaste tu semana\./);
  });

  it("corregir la intensidad de una hecha cuenta al tiro: no deja dos exigentes seguidas (ADR 0036)", () => {
    const yesterday = D(1);
    const w = state({
      currentSessions: [s(1, yesterday, { status: "done", loggedIntensity: "moderate" }), s(2, TODAY, { intensity: "hard", purpose: "quality" }), s(3, D(6))],
      logs: [{ date: yesterday, sportId: "swimming", durationMin: 45, intensity: "moderate", source: "manual", plannedSessionId: id(1), tap: true }],
    });
    const r = save(planEdit(w, { kind: "update", sessionId: id(1), changes: { intensity: "hard" } }, [], PLAN));
    expect(r.rpc.warnings).toEqual([]);
    expect(r.rpc.sessions.find((x) => x.date === TODAY)?.intensity ?? "easy").not.toBe("hard");
    expect(r.rpc.sessions.every((x) => !("loggedIntensity" in x))).toBe(true);
  });

  it("al mover de día un gimnasio hecho, sus ejercicios se mueven con el registro (ADR 0040)", () => {
    const rows = ["Press de banca", "Remo sentado", "Press militar"].map((exercise) => ({ exercise, sets: 3, reps: 10, kg: 30 }));
    const w = state({
      baseTargetDays: 2,
      focusSportId: null,
      sports: ["swimming", "running", "gym"].map((sportId) => ({ sportId, typicalDurationMin: 45 })),
      currentSessions: [s(1, D(0), { sportId: "gym", status: "done" }), s(2, D(5))],
      logs: [{ id: "log-1", date: D(0), sportId: "gym", durationMin: 45, source: "manual", plannedSessionId: id(1), tap: true }],
      gym: [{ logId: "log-1", date: D(0), rows }],
    });
    const r = save(planEdit(w, { kind: "update", sessionId: id(1), changes: { date: D(1) } }, [], PLAN));
    // El tren superior ya está trabajado el martes: el turno que queda es para las piernas.
    expect(r.rpc.sessions.map((x) => [x.date, x.sportId])).toEqual([[D(1), "gym"], [expect.any(String), "running"]]);
  });

  it("envía los estados de todas las sesiones que leyó (para detectar un check-in simultáneo)", () => {
    const r = save(planEdit(state(), { kind: "update", sessionId: id(3), changes: { durationMin: 30 } }, [], PLAN));
    expect(r.rpc.expectedStatuses).toEqual({ [id(1)]: "done", [id(2)]: "pending", [id(3)]: "pending" });
    expect(r.rpc.expectedPlanId).toBe(PLAN);
  });

  it("agregar de hoy en adelante sube la meta de la semana", () => {
    const r = save(planEdit(state(), { kind: "add", session: { date: D(2), sportId: "tennis", durationMin: 60, intensity: "moderate" } }, [], PLAN));
    expect(r.rpc.targetDaysAdjust).toBe(1);
    expect(r.rpc.sessions.at(-1)).toMatchObject({ date: D(2), status: "pending", editedByUser: true });
    expect(r.rpc.sessions.at(-1)).not.toHaveProperty("sourceId");
    expect(r.rpc.rationale).toMatch(/4 días/);
  });

  it("quitar con 'un día menos' baja la meta y no mueve las demás", () => {
    const st = state({ currentSessions: [s(1, D(0), { status: "done" }), s(2, D(4)), s(3, D(6))] });
    const r = save(planEdit(st, { kind: "remove", sessionId: id(3), mode: "fewer" }, [], PLAN));
    expect(r.rpc.targetDaysAdjust).toBe(-1);
    expect(r.rpc.sessions.map((x) => x.sourceId)).toEqual([id(1), id(2)]);
    expect(r.rpc.rationale).toMatch(/^Editaste tu semana\./);
  });

  it("si al quitar una sesión la exigente del motor queda de más, el motor reacomoda lo suyo (no es un error)", () => {
    // Quedan 2 sesiones: 1 exigente de 2 supera 1 de cada 3.
    const r = save(planEdit(state(), { kind: "remove", sessionId: id(3), mode: "fewer" }, [], PLAN));
    expect(r.rpc.targetDaysAdjust).toBe(-1);
    expect(r.rpc.sessions.filter((x) => x.intensity === "hard")).toEqual([]);
    expect(r.rpc.warnings).toEqual([]);
    expect(r.rpc.rationale).toMatch(/reacomodé/);
  });

  it("quitar con 'reubícala' mantiene la meta y el motor pone otra sesión", () => {
    const r = save(planEdit(state(), { kind: "remove", sessionId: id(3), mode: "relocate" }, [], PLAN));
    expect(r.rpc.targetDaysAdjust).toBe(0);
    expect(r.rpc.sessions).toHaveLength(3);
    expect(r.rpc.sessions.some((x) => x.sourceId === id(3))).toBe(false);
    // "Reubícala" de verdad: ninguna sesión pendiente queda el domingo que quitaste.
    expect(r.rpc.sessions.filter((x) => x.status === "pending").map((x) => x.date)).not.toContain(D(6));
    expect(r.rpc.rationale).toMatch(/reacomodé/);
  });

  it("'reubícala' dice qué días quedan con sesión", () => {
    const r = save(planEdit(state(), { kind: "remove", sessionId: id(3), mode: "relocate" }, [], PLAN));
    const dates = r.rpc.sessions.filter((x) => x.status === "pending").map((x) => x.date).sort();
    expect(r.notices).toContain(pendingDaysNotice(dates));
  });

  it("'reubícala' la sesión de hoy (No pude): sale de hoy y no se pierde", () => {
    const st = state({ currentSessions: [s(1, D(0), { status: "done" }), s(2, TODAY), s(3, D(6))] });
    const r = save(planEdit(st, { kind: "remove", sessionId: id(2), mode: "relocate" }, [], PLAN));
    const pending = r.rpc.sessions.filter((x) => x.status === "pending");
    expect(pending).toHaveLength(2);
    expect(pending.map((x) => x.date)).not.toContain(TODAY);
  });

  it("'reubícala' sin otro día posible no guarda nada: la sesión no desaparece en silencio", () => {
    const st = state({
      currentSessions: [s(1, D(0), { status: "done" }), s(2, TODAY), s(3, D(6))],
      calendar: { availableDates: [D(0), TODAY, D(6)] },
    });
    expect(planEdit(st, { kind: "remove", sessionId: id(2), mode: "relocate" }, [], PLAN)).toEqual({ kind: "error", message: NO_OTHER_DAY });
  });

  it("'reubícala' si hoy ya cuenta con otro entrenamiento: dice que la meta está cubierta, no que faltan días", () => {
    const st = state({ currentSessions: [s(1, D(0), { status: "done" }), s(2, TODAY), s(4, TODAY, { status: "done" }), s(3, D(6))] });
    expect(planEdit(st, { kind: "remove", sessionId: id(2), mode: "relocate" }, [], PLAN)).toEqual({ kind: "error", message: GOAL_COVERED });
  });

  it("los días pendientes se nombran una vez, en orden y en español", () => {
    expect(pendingDaysNotice([D(6), D(3), D(5), D(3)])).toBe("Con este cambio, te quedan sesiones el jueves, sábado y domingo.");
    expect(pendingDaysNotice([D(3)])).toBe("Con este cambio, te queda una sesión el jueves.");
    expect(pendingDaysNotice([D(3), D(3)])).toBe("Con este cambio, te quedan sesiones el jueves.");
  });

  it("un ajuste guardado ya en el máximo no sube más (meta 7)", () => {
    const r = save(planEdit(state({ baseTargetDays: 6, targetDaysAdjust: 1 }), { kind: "add", session: { date: D(5), sportId: "tennis", durationMin: 60, intensity: "moderate" } }, [], PLAN));
    expect(r.rpc.targetDaysAdjust).toBe(1);
  });
});

describe("planEdit — días pasados y registros", () => {
  it("marcar hecha una sesión pasada olvidada escribe su registro con todos los campos", () => {
    const st = state({ currentSessions: [s(1, D(1)), s(2, D(4)), s(3, D(6))], logs: [] });
    const r = save(planEdit(st, { kind: "update", sessionId: id(1), changes: { status: "done" } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(1))).toMatchObject({ status: "done", log: "write", logFields: ["date", "sportId", "durationMin", "intensity"] });
  });

  it("corregir el deporte de una hecha solo corrige ese campo del registro (la duración real se conserva)", () => {
    const r = save(planEdit(state(), { kind: "update", sessionId: id(1), changes: { sportId: "tennis" } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(1))).toMatchObject({ sportId: "tennis", editedByUser: true, log: "write", logFields: ["sportId"] });
  });

  it("desmarcar una hecha borra su registro y el motor ya no cuenta ese día (rearma desde hoy)", () => {
    // Meta 3: lunes hecho + 2 del motor. Si el lunes no fue, el motor necesita 3 días desde hoy.
    const r = save(planEdit(state(), { kind: "update", sessionId: id(1), changes: { status: "skipped" } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(1))).toMatchObject({ status: "skipped", log: "clear" });
    const futureDays = new Set(r.rpc.sessions.filter((x) => x.date >= TODAY && x.status === "pending").map((x) => x.date));
    expect(futureDays.size).toBe(3);
    expect(r.rpc.rationale).toMatch(/reacomodé/);
  });

  it("agregar una sesión pasada (hecha) la registra y el motor planifica un día menos", () => {
    const r = save(planEdit(state(), { kind: "add", session: { date: D(1), sportId: "tennis", durationMin: 60, intensity: "moderate" } }, [], PLAN));
    expect(r.rpc.targetDaysAdjust).toBe(0);
    expect(r.rpc.sessions.find((x) => x.date === D(1))).toMatchObject({ status: "done", log: "write" });
    const futureDays = new Set(r.rpc.sessions.filter((x) => x.date >= TODAY && x.status === "pending").map((x) => x.date));
    expect(futureDays.size).toBe(1);
  });

  it("registrar un día pasado: la nota dice qué día cambió y a qué, sin repetir lo que registraste", () => {
    const names = { swimming: "Natación", tennis: "Tenis" };
    const r = save(planEdit(state({ sportNames: names }), { kind: "add", session: { date: D(1), sportId: "tennis", durationMin: 60, intensity: "moderate" } }, [], PLAN));
    const [note] = r.rpc.rationale.split(". ");
    expect(note).toMatch(new RegExp(`^${REARRANGED_ON_EDIT}: `));
    expect(note).toMatch(/descanso \(antes, natación\)/);
    expect(note).not.toMatch(/martes|hoy/);
  });

  it("si al rearmar todo queda igual, no dice que reacomodó", () => {
    const base = state();
    const first = save(planEdit(base, { kind: "add", session: { date: D(1), sportId: "tennis", durationMin: 60, intensity: "moderate" } }, [], PLAN));
    const stored = first.rpc.sessions.map((x, i) => ({ ...x, sourceId: id(i + 10) })) as StoredSession[];
    const past = stored.find((x) => x.date === D(1))!;
    const logs = [...base.logs.map((l) => ({ ...l, plannedSessionId: stored.find((x) => x.date === D(0))!.sourceId })), { date: D(1), sportId: "tennis", durationMin: 60, source: "manual" as const, plannedSessionId: past.sourceId, tap: true }];
    // Corregir los minutos de lo ya registrado no cambia lo que queda.
    const again = save(planEdit(state({ currentSessions: stored, logs }), { kind: "update", sessionId: past.sourceId, changes: { durationMin: 55 } }, [], PLAN));
    expect(again.rpc.rationale).toMatch(/^Editaste tu semana\. /);
  });

  it("una hecha que no cambió no toca su registro", () => {
    const r = save(planEdit(state(), { kind: "update", sessionId: id(3), changes: { durationMin: 30 } }, [], PLAN));
    expect(r.rpc.sessions[0]).not.toHaveProperty("log");
  });
});

describe("planEdit — advertencias", () => {
  // Hoy (miércoles) ya hiciste una exigente; mover el domingo al jueves como exigente queda pegado a ella.
  const withHardToday = () =>
    state({
      currentSessions: [s(1, D(0), { status: "done" }), s(2, D(2), { status: "done", intensity: "hard" }), s(3, D(6))],
      logs: [
        { date: D(0), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(1), tap: true },
        { date: D(2), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(2), tap: true },
      ],
    });
  const hardThursday = { kind: "update", sessionId: id(3), changes: { date: D(3), intensity: "hard" } } as const;

  it("una advertencia de tu edición pide confirmación, con alternativa", () => {
    const r = planEdit(withHardToday(), hardThursday, [], PLAN);
    expect(r.kind).toBe("confirm");
    if (r.kind !== "confirm") return;
    expect(r.planId).toBe(PLAN);
    const w = r.warnings.find((x) => x.rule === "hard_back_to_back");
    expect(w?.alternative).toEqual({ intensity: "moderate" });
    expect(w?.message).toMatch(/48 horas/);
  });

  it("confirmada, se guarda con las advertencias y las reglas aceptadas", () => {
    const first = planEdit(withHardToday(), hardThursday, [], PLAN);
    if (first.kind !== "confirm") throw new Error("se esperaba confirmación");
    const r = save(planEdit(withHardToday(), hardThursday, first.warnings.map((x) => x.rule), PLAN));
    expect(r.rpc.warnings.map((x) => x.rule)).toContain("hard_back_to_back");
    expect(r.rpc.acceptedRules).toContain("hard_back_to_back");
  });

  it("toda edición exige el plan que viste (también agregar): si no calza, el plan cambió", () => {
    expect(planEdit(withHardToday(), hardThursday, ["hard_back_to_back"], id(99))).toEqual({ kind: "error", message: STALE });
    expect(planEdit(withHardToday(), hardThursday, ["hard_back_to_back"], null)).toEqual({ kind: "error", message: STALE });
    const add = { kind: "add", session: { date: D(5), sportId: "tennis", durationMin: 60, intensity: "moderate" } } as const;
    expect(planEdit(state(), add, [], null)).toEqual({ kind: "error", message: STALE });
  });

  it("aceptar otra regla no basta", () => {
    expect(planEdit(withHardToday(), hardThursday, ["session_spike"], PLAN).kind).toBe("confirm");
  });

  it("una exigente tuya pegada a una del motor no se te pide aceptar: el motor mueve la suya", () => {
    // Domingo → jueves exigente; el viernes es exigente del motor.
    const r = save(planEdit(state(), hardThursday, [], PLAN));
    expect(r.rpc.warnings).toEqual([]);
    expect(r.rpc.sessions.find((x) => x.sourceId === id(3))).toMatchObject({ date: D(3), intensity: "hard", editedByUser: true });
    const hardDays = r.rpc.sessions.filter((x) => x.intensity === "hard").map((x) => x.date);
    expect(hardDays).not.toContain(D(4));
    expect(r.rpc.rationale).toMatch(/reacomodé/);
  });

  it("una advertencia en sesiones del motor no se te pide aceptar: el motor reacomoda lo suyo", () => {
    // El viernes (del motor) ya no está entre tus horarios.
    const st = state({ calendar: { availableDates: datesOfWeek(MON).filter((d) => d !== D(4)) } });
    const r = save(planEdit(st, { kind: "update", sessionId: id(3), changes: { durationMin: 30 } }, [], PLAN));
    expect(r.rpc.warnings).toEqual([]);
    expect(r.rpc.sessions.some((x) => x.date === D(4))).toBe(false);
    expect(r.rpc.sessions.find((x) => x.sourceId === id(3))).toMatchObject({ durationMin: 30, editedByUser: true });
  });

  it("al rearmar se conserva la sesión que editaste aunque solo cambiara su estado (y su registro se borra)", () => {
    // Hoy hecha (del motor) → la desmarcas; además el viernes ya no está entre tus horarios (fuerza rearmar).
    const st = state({
      currentSessions: [s(1, D(0), { status: "done" }), s(2, D(2), { status: "done" }), s(3, D(4))],
      logs: [
        { date: D(0), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(1), tap: true },
        { date: D(2), sportId: "swimming", durationMin: 45, source: "manual", plannedSessionId: id(2), tap: true },
      ],
      calendar: { availableDates: datesOfWeek(MON).filter((d) => d !== D(4)) },
    });
    const r = save(planEdit(st, { kind: "update", sessionId: id(2), changes: { status: "pending" } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(2))).toMatchObject({ date: D(2), status: "pending", log: "clear" });
    expect(r.rpc.sessions.filter((x) => x.date === D(2))).toHaveLength(1);
  });

  it("un bloqueo nunca se guarda", () => {
    const st = state({ calendar: { availableDates: datesOfWeek(MON), awayDates: [D(5)], placeBoundSports: ["swimming"] } });
    const r = planEdit(st, { kind: "update", sessionId: id(3), changes: { date: D(5) } }, ["date_not_available"], PLAN);
    expect(r.kind).toBe("error");
  });
});

describe("planEdit — errores", () => {
  it("sin plan, o con una sesión que ya no existe: el plan cambió", () => {
    expect(planEdit(state({ planId: null }), { kind: "remove", sessionId: id(3), mode: "fewer" }, [], PLAN)).toEqual({ kind: "error", message: STALE });
    expect(planEdit(state(), { kind: "remove", sessionId: id(42), mode: "fewer" }, [], PLAN)).toEqual({ kind: "error", message: STALE });
  });

  it("un deporte que no es tuyo no se acepta", () => {
    const r = planEdit(state(), { kind: "update", sessionId: id(3), changes: { sportId: "padel" } }, [], PLAN);
    expect(r).toMatchObject({ kind: "error", message: expect.stringMatching(/deporte/) });
  });

  it("los errores de applyPlanEdit llegan en palabras", () => {
    const r = planEdit(state(), { kind: "update", sessionId: id(3), changes: { date: D(1) } }, [], PLAN);
    expect(r).toMatchObject({ kind: "error", message: expect.stringMatching(/pasada|no ha pasado/) });
  });
});

describe("notas del plan en Hoy", () => {
  it("se explica la adaptación diaria, una sesión tuya reemplazada y lo reacomodado al editar", () => {
    expect(showsPlanNote("daily_adapt", "Reacomodé…")).toBe(true);
    expect(showsPlanNote("calendar_changed", `${releasedNote(1)} Plan…`)).toBe(true);
    expect(showsPlanNote("daily_adapt", `${releasedNote(2)} Plan…`)).toBe(true);
    expect(showsPlanNote("user_edit", `${REARRANGED_ON_EDIT}: viernes, tenis (antes, natación). Tu meta…`)).toBe(true);
    // Las notas guardadas antes de decir qué cambió se siguen mostrando.
    expect(showsPlanNote("user_edit", "Editaste tu semana y reacomodé lo que queda desde hoy. Tu meta…")).toBe(true);
  });

  it("lo que pediste tal cual no necesita nota", () => {
    expect(showsPlanNote("user_edit", "Editaste tu semana. Tu meta de esta semana: 3 días.")).toBe(false);
    expect(showsPlanNote("setup_changed", "Plan actualizado desde hoy por cambios en tu configuración: …")).toBe(false);
    expect(showsPlanNote(null, null)).toBe(false);
  });

  it("la nota de sesiones reemplazadas usa singular y plural, y no existe sin sesiones", () => {
    expect(releasedNote(0)).toBeNull();
    expect(releasedNote(1)).toMatch(/^Una sesión que habías editado/);
    expect(releasedNote(3)).toMatch(/^3 sesiones que habías editado/);
  });

  it("lo que reacomoda una edición empieza con la nota que reconoce Hoy", () => {
    const r = save(planEdit(state(), { kind: "remove", sessionId: id(3), mode: "relocate" }, [], PLAN));
    expect(showsPlanNote("user_edit", r.rpc.rationale)).toBe(true);
  });
});

describe("razones del motor al editar (ADR 0021)", () => {
  const R = (code: "spread" | "hard" | "recovery" | "moderate") => ({ code }) as const;
  const withReasons = state({
    currentSessions: [
      s(1, D(0), { status: "done" }),
      s(2, D(4), { intensity: "hard", purpose: "quality", reasons: [R("spread"), { code: "focus", sportId: "swimming" }, R("hard")] }),
      s(3, D(5), { intensity: "easy", purpose: "recovery", reasons: [R("spread"), { code: "focus", sportId: "swimming" }, R("recovery")] }),
    ],
  });

  it("las sesiones del motor que no tocas conservan sus razones; la editada las pierde", () => {
    const r = save(planEdit(withReasons, { kind: "update", sessionId: id(3), changes: { durationMin: 30 } }, [], PLAN));
    const sat = r.rpc.sessions.find((x) => x.sourceId === id(3))!;
    expect(sat).not.toHaveProperty("reasons");
    expect(sat.editedByUser).toBe(true);
  });

  it("al bajar la exigente del viernes, el sábado pierde 'suave porque viene después de una exigente'", () => {
    const r = save(planEdit(withReasons, { kind: "update", sessionId: id(2), changes: { intensity: "moderate" } }, [], PLAN));
    const sat = r.rpc.sessions.find((x) => x.sourceId === id(3))!;
    expect(sat.reasons).toEqual([{ code: "focus", sportId: "swimming" }]);
  });

  it("pruneNeighborReasons solo toca el mismo día o los vecinos", () => {
    const reasons = [R("spread"), { code: "rotation", sportId: "tennis" } as const, R("recovery")];
    expect(pruneNeighborReasons(reasons, D(5), [D(4)])).toEqual([{ code: "rotation", sportId: "tennis" }]);
    expect(pruneNeighborReasons(reasons, D(6), [D(4)])).toEqual(reasons);
  });
});

describe("fútbol con plan B al editar (ADR 0021)", () => {
  const football = state({
    sports: [{ sportId: "football", typicalDurationMin: 90 }, { sportId: "swimming", typicalDurationMin: 45 }, { sportId: "running", typicalDurationMin: 40 }],
    partnerSports: ["football"],
    focusSportId: null,
    calendar: { availableDates: datesOfWeek(MON), awayDates: [D(5)], placeBoundSports: ["swimming"] },
    currentSessions: [
      s(1, D(0), { status: "done" }),
      s(2, D(4), { sportId: "football", durationMin: 90, alt: { sportId: "swimming", durationMin: 45 } }),
      s(3, D(6)),
    ],
  });

  it("cambiar solo la duración conserva el plan B", () => {
    const r = save(planEdit(football, { kind: "update", sessionId: id(2), changes: { durationMin: 80 } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(2))!.alt).toEqual({ sportId: "swimming", durationMin: 45 });
  });

  it("moverla a un día fuera de casa sin piscina recalcula el plan B para ese día", () => {
    const r = save(planEdit(football, { kind: "update", sessionId: id(2), changes: { date: D(5) } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(2))!.alt).toEqual({ sportId: "running", durationMin: 40 });
  });

  it("cambiarle el deporte quita el plan B", () => {
    const r = save(planEdit(football, { kind: "update", sessionId: id(2), changes: { sportId: "running", durationMin: 40 } }, [], PLAN));
    expect(r.rpc.sessions.find((x) => x.sourceId === id(2))).not.toHaveProperty("alt");
  });
});

describe("planEdit — registrar hoy algo fuera del plan (ADR 0034)", () => {
  const add = (date: string) => ({ kind: "add", session: { date, sportId: "tennis", durationMin: 100, intensity: "hard" }, done: true }) as const;
  it("queda hecha, con su registro, sin subir la meta ni pedir confirmación", () => {
    const r = save(planEdit(state(), add(state().today), [], PLAN));
    expect(r.rpc.sessions.find((s) => s.sportId === "tennis" && s.date === state().today && s.durationMin === 100)).toMatchObject({ status: "done", log: "write" });
    expect(r.rpc.targetDaysAdjust).toBe(0);
    expect(r.rpc.warnings).toEqual([]);
  });
  const withToday = (extra: object, more: StoredSession[] = []) => {
    const base = state();
    const mine: StoredSession = { sourceId: "33333333-3333-4333-8333-333333333333", date: base.today, sportId: "swimming", durationMin: 45, intensity: "easy", status: "pending", ...extra };
    return state({ currentSessions: [...base.currentSessions.filter((s) => s.date < base.today), mine, ...more] });
  };
  const today = state().today;
  const pendingToday = (r: ReturnType<typeof save>) => r.rpc.sessions.filter((s) => s.date === today && s.status === "pending");
  it("lo pendiente de hoy se conserva, aunque el motor tenga que mover la exigente de mañana", () => {
    const hard: StoredSession = { sourceId: "44444444-4444-4444-8444-444444444444", date: addDays(today, 1), sportId: "swimming", durationMin: 45, intensity: "hard", status: "pending" };
    const r = save(planEdit(withToday({}, [hard]), add(today), [], PLAN));
    expect(pendingToday(r)).toHaveLength(1);
    expect(r.rpc.sessions.some((s) => s.date === addDays(today, 1) && s.intensity === "hard")).toBe(false);
  });
  it("si se pasa del tope diario, cede lo pendiente (también lo tuyo): un hecho no se rechaza", () => {
    for (const extra of [{}, { editedByUser: true }]) {
      const long = add(today);
      const r = save(planEdit(withToday(extra), { ...long, session: { ...long.session, durationMin: 150 } }, [], PLAN));
      expect(pendingToday(r)).toHaveLength(0);
      expect(r.rpc.sessions.some((s) => s.durationMin === 150 && s.status === "done")).toBe(true);
    }
  });
  it("un día futuro no puede quedar hecho", () => {
    expect(planEdit(state(), add(D(6)), [], PLAN).kind).toBe("error");
  });
});

describe("registrar hoy con un plan que ya no cabe en el horario (ADR 0038)", () => {
  it("lo hecho se guarda y cede lo pendiente de hoy", () => {
    const w = state({
      currentSessions: [s(1, D(0), { status: "done" }), s(2, TODAY, { sportId: "running", durationMin: 90 })],
      sports: [{ sportId: "running", typicalDurationMin: 90 }, { sportId: "swimming", typicalDurationMin: 30 }],
      focusSportId: "running",
      calendar: { availableDates: datesOfWeek(MON), freeMinutes: { [TODAY]: 45 } },
    });
    const r = save(planEdit(w, { kind: "add", session: { date: TODAY, sportId: "swimming", durationMin: 30, intensity: "easy" }, done: true }, [], PLAN));
    expect(r.rpc.sessions.filter((x) => x.date === TODAY)).toMatchObject([{ sportId: "swimming", status: "done" }]);
  });
});

describe("planEdit con plan fijo (ADR 0047)", () => {
  // Fijo: natación lunes, miércoles y viernes. El lunes quedó hecho; hoy es miércoles.
  const fixed = (weekday: number) => ({ weekday, sportId: "swimming", part: "morning" as const });
  const own = (extra: Partial<EditFlowState> = {}) =>
    state({
      currentSessions: [s(1, D(0), { status: "done" }), s(2, TODAY), s(3, D(4))],
      sports: [{ sportId: "swimming", typicalDurationMin: 45 }],
      routine: [fixed(0), fixed(2), fixed(4)],
      ...extra,
    });
  const pendingOf = (r: ReturnType<typeof planEdit>) => save(r).rpc.sessions.filter((x) => x.status === "pending").map((x) => x.date).sort();

  it("Ponla otro día: la de hoy va al fin de semana y la del viernes no se toca", () => {
    const r = save(planEdit(own(), { kind: "remove", sessionId: id(2), mode: "relocate" }, [], PLAN));
    expect(pendingOf(r)).toEqual([D(4), D(6)]);
    expect(r.rpc.sessions.find((x) => x.date === D(6))?.reasons?.[0]).toEqual({ code: "routine_moved", sportId: "swimming", weekday: 2 });
  });

  it("sin otro día con horario no cambia nada y lo dice", () => {
    const r = planEdit(own({ calendar: { availableDates: [D(0), TODAY, D(4)] } }), { kind: "remove", sessionId: id(2), mode: "relocate" }, [], PLAN);
    expect(r).toEqual({ kind: "error", message: NO_OTHER_DAY });
  });

  it("si la mueves tú a mañana, al rearmar no vuelve a hoy ni desaparece la del viernes", () => {
    const w = own();
    const moved = w.currentSessions.map((x) => (x.sourceId === id(2) ? { ...x, date: D(3), editedByUser: true } : x));
    // Corregir el lunes obliga a rearmar lo que queda.
    const r = planEdit({ ...w, currentSessions: moved }, { kind: "update", sessionId: id(1), changes: { durationMin: 40 } }, [], PLAN);
    expect(pendingOf(r)).toEqual([D(3), D(4)]);
  });

  it("los días pendientes del motor no incluyen lo tuyo, lo hecho ni lo pasado", () => {
    expect(enginePendingDates([s(1, D(0)), s(2, TODAY), s(3, D(3), { editedByUser: true }), s(4, D(4), { status: "skipped" }), s(5, D(5))], TODAY)).toEqual([TODAY, D(5)]);
  });
});
