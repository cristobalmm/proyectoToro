import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { alternativeFor, applyPlanEdit, effectiveTargetDays, firstWeekTargetDays, weekTargetsOf, nextTargetAdjust, releaseBlockedEdits, unacceptedWarnings } from "./edit";
import type { EditCtx, PlanEdit, SessionChanges } from "./edit";
import * as core from "./index";
import { validatePlanV2 } from "./planner";
import type { PlanCheck, PlanContextV2, PlanValidationV2 } from "./planner";
import type { PlannedSession } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13. Hoy: miércoles 9.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);
const TODAY = D(2);
const NEXT_MON = D(7);
const PREV_SUN = D(-1);
const ctx: EditCtx = { weekStart: MON, today: TODAY };

const session = (date: string, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending", ...extra,
});

/** Semana típica a mitad de semana. */
const base = (): PlannedSession[] => [
  session(D(0), { status: "done", purpose: "base" }), // 0 · lunes, hecha
  session(D(1), { sportId: "tennis", durationMin: 60, status: "skipped", purpose: "base" }), // 1 · martes, omitida
  session(D(2), { intensity: "hard", purpose: "quality" }), // 2 · hoy, pendiente
  session(D(4), { sportId: "tennis", durationMin: 60, purpose: "base" }), // 3 · viernes, pendiente
  session(D(5), { intensity: "easy", purpose: "recovery" }), // 4 · sábado, pendiente
  session(D(3), { status: "moved" }), // 5 · jueves, movida
];

const ok = (r: ReturnType<typeof applyPlanEdit>) => {
  if (!r.ok) throw new Error(`se esperaba ok, llegó ${r.error}`);
  return r;
};
const errorOf = (r: ReturnType<typeof applyPlanEdit>) => (r.ok ? null : r.error);
const update = (index: number, changes: SessionChanges): PlanEdit => ({ kind: "update", index, changes });

describe("edit — exportaciones", () => {
  it("index.ts re-exporta las funciones de edición", () => {
    expect(typeof core.applyPlanEdit).toBe("function");
    expect(typeof core.unacceptedWarnings).toBe("function");
    expect(typeof core.alternativeFor).toBe("function");
    expect(typeof core.effectiveTargetDays).toBe("function");
  });
});

describe("applyPlanEdit — validación general", () => {
  it("rechaza un índice fuera de rango, negativo o no entero", () => {
    for (const index of [-1, 6, 100, 1.5, Number.NaN]) {
      expect(errorOf(applyPlanEdit(base(), update(index, { durationMin: 30 }), ctx)), `índice ${index}`).toBe("index_out_of_range");
      expect(errorOf(applyPlanEdit(base(), { kind: "remove", index, mode: "fewer" }, ctx)), `índice ${index}`).toBe("index_out_of_range");
    }
  });

  it("en una semana vacía cualquier índice está fuera de rango", () => {
    expect(errorOf(applyPlanEdit([], update(0, { durationMin: 30 }), ctx))).toBe("index_out_of_range");
    expect(errorOf(applyPlanEdit([], { kind: "remove", index: 0, mode: "relocate" }, ctx))).toBe("index_out_of_range");
  });

  it("una sesión movida no se puede editar ni quitar", () => {
    expect(errorOf(applyPlanEdit(base(), update(5, { durationMin: 30 }), ctx))).toBe("not_editable");
    expect(errorOf(applyPlanEdit(base(), { kind: "remove", index: 5, mode: "fewer" }, ctx))).toBe("not_editable");
  });

  it("una sesión de otra semana no se puede editar", () => {
    const sessions = [...base(), session(NEXT_MON), session(PREV_SUN, { status: "done" })];
    expect(errorOf(applyPlanEdit(sessions, update(6, { durationMin: 30 }), ctx))).toBe("outside_week");
    expect(errorOf(applyPlanEdit(sessions, update(7, { durationMin: 30 }), ctx))).toBe("outside_week");
  });

  it("nunca modifica el arreglo de entrada ni sus sesiones", () => {
    const edits: PlanEdit[] = [
      update(3, { durationMin: 75, intensity: "hard" }),
      { kind: "remove", index: 3, mode: "fewer" },
      { kind: "add", session: { date: D(6), sportId: "tennis", durationMin: 60, intensity: "moderate" } },
      update(5, { durationMin: 10 }), // error
    ];
    for (const edit of edits) {
      const input = base();
      const snapshot = structuredClone(input);
      const r = applyPlanEdit(input, edit, ctx);
      expect(input).toEqual(snapshot);
      if (r.ok) expect(r.sessions).not.toBe(input);
    }
  });
});

describe("applyPlanEdit — update", () => {
  it("cambia la sesión, la marca como editada por ti y borra su purpose", () => {
    const r = ok(applyPlanEdit(base(), update(3, { durationMin: 75, intensity: "hard" }), ctx));
    expect(r.sessions[3]).toEqual({ date: D(4), sportId: "tennis", durationMin: 75, intensity: "hard", status: "pending", editedByUser: true });
    expect(Object.hasOwn(r.sessions[3]!, "purpose")).toBe(false);
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBe(3);
  });

  it("deja el resto de las sesiones iguales y en el mismo orden", () => {
    const before = base();
    const r = ok(applyPlanEdit(before, update(3, { sportId: "swimming" }), ctx));
    expect(r.sessions).toHaveLength(before.length);
    r.sessions.forEach((s, i) => {
      if (i !== 3) expect(s).toEqual(before[i]);
    });
  });

  it("cambia el deporte", () => {
    const r = ok(applyPlanEdit(base(), update(4, { sportId: "tennis" }), ctx));
    expect(r.sessions[4]).toMatchObject({ sportId: "tennis", editedByUser: true });
  });

  it("mueve una sesión futura a otro día futuro de la semana", () => {
    const r = ok(applyPlanEdit(base(), update(3, { date: D(6) }), ctx));
    expect(r.sessions[3]).toMatchObject({ date: D(6), status: "pending", editedByUser: true });
  });

  it("mueve una sesión futura a hoy (hoy cuenta como 'de hoy en adelante')", () => {
    expect(ok(applyPlanEdit(base(), update(3, { date: TODAY }), ctx)).sessions[3]?.date).toBe(TODAY);
  });

  it("mueve una sesión de hoy a un día futuro", () => {
    expect(ok(applyPlanEdit(base(), update(2, { date: D(6) }), ctx)).sessions[2]?.date).toBe(D(6));
  });

  it("mueve una sesión pasada a otro día pasado de la semana", () => {
    const r = ok(applyPlanEdit(base(), update(0, { date: D(1) }), ctx));
    expect(r.sessions[0]).toMatchObject({ date: D(1), status: "done", editedByUser: true });
  });

  it("corrige una sesión pasada: deporte, duración e intensidad distintos a lo planificado", () => {
    const r = ok(applyPlanEdit(base(), update(0, { sportId: "tennis", durationMin: 90, intensity: "hard" }), ctx));
    expect(r.sessions[0]).toEqual({ date: D(0), sportId: "tennis", durationMin: 90, intensity: "hard", status: "done", editedByUser: true });
  });

  it("no cruza hoy: una sesión futura no pasa a un día pasado", () => {
    expect(errorOf(applyPlanEdit(base(), update(3, { date: D(1) }), ctx))).toBe("crosses_today");
    expect(errorOf(applyPlanEdit(base(), update(2, { date: D(0) }), ctx))).toBe("crosses_today");
  });

  it("no cruza hoy: una sesión pasada no pasa a hoy ni al futuro", () => {
    expect(errorOf(applyPlanEdit(base(), update(0, { date: TODAY }), ctx))).toBe("crosses_today");
    expect(errorOf(applyPlanEdit(base(), update(1, { date: D(5) }), ctx))).toBe("crosses_today");
  });

  it("no mueve una sesión fuera de la semana", () => {
    expect(errorOf(applyPlanEdit(base(), update(3, { date: NEXT_MON }), ctx))).toBe("outside_week");
    expect(errorOf(applyPlanEdit(base(), update(0, { date: PREV_SUN }), ctx))).toBe("outside_week");
  });

  describe("estado", () => {
    it("una sesión pasada se puede marcar hecha u omitida", () => {
      expect(ok(applyPlanEdit(base(), update(1, { status: "done" }), ctx)).sessions[1]?.status).toBe("done");
      expect(ok(applyPlanEdit(base(), update(0, { status: "skipped" }), ctx)).sessions[0]?.status).toBe("skipped");
    });

    it("una pendiente pasada (olvidada) se puede marcar hecha", () => {
      const sessions = [session(D(1))];
      expect(ok(applyPlanEdit(sessions, update(0, { status: "done" }), ctx)).sessions[0]).toMatchObject({ status: "done" });
    });

    it("cambiar solo el estado no la vuelve tuya: conserva purpose y no marca editedByUser", () => {
      const r = ok(applyPlanEdit(base(), update(1, { status: "done" }), ctx));
      expect(r.sessions[1]).toMatchObject({ status: "done", purpose: "base" });
      expect(r.sessions[1]?.editedByUser).toBeUndefined();
    });

    it("un cambio con los mismos valores tampoco la vuelve tuya", () => {
      const r = ok(applyPlanEdit(base(), update(3, { sportId: "tennis", durationMin: 60 }), ctx));
      expect(r.sessions[3]).toEqual(base()[3]);
    });

    it("cambios vacíos no cambian nada", () => {
      expect(ok(applyPlanEdit(base(), update(2, {}), ctx)).sessions).toEqual(base());
    });

    it("una sesión pasada no puede quedar pendiente", () => {
      expect(errorOf(applyPlanEdit(base(), update(0, { status: "pending" }), ctx))).toBe("invalid_status");
    });

    it("hoy se puede marcar hecha, omitida o pendiente", () => {
      for (const status of ["done", "skipped", "pending"] as const) {
        expect(ok(applyPlanEdit(base(), update(2, { status }), ctx)).sessions[2]?.status, status).toBe(status);
      }
    });

    it("una sesión futura no puede quedar hecha ni omitida", () => {
      expect(errorOf(applyPlanEdit(base(), update(3, { status: "done" }), ctx))).toBe("invalid_status");
      expect(errorOf(applyPlanEdit(base(), update(3, { status: "skipped" }), ctx))).toBe("invalid_status");
    });

    it("el estado se valida con la fecha resultante: hoy → viernes y hecha es inválido", () => {
      expect(errorOf(applyPlanEdit(base(), update(2, { date: D(4), status: "done" }), ctx))).toBe("invalid_status");
    });

    it("una sesión hecha hoy mantiene su estado al moverla a un día futuro solo si vuelve a pendiente", () => {
      const sessions = [session(TODAY, { status: "done" })];
      expect(errorOf(applyPlanEdit(sessions, update(0, { date: D(5) }), ctx))).toBe("invalid_status");
      expect(ok(applyPlanEdit(sessions, update(0, { date: D(5), status: "pending" }), ctx)).sessions[0]).toMatchObject({ date: D(5), status: "pending" });
    });

    it("nunca se puede poner el estado 'moved'", () => {
      for (const index of [0, 2, 3]) {
        expect(errorOf(applyPlanEdit(base(), update(index, { status: "moved" }), ctx)), `índice ${index}`).toBe("invalid_status");
      }
    });
  });
});

describe("applyPlanEdit — remove", () => {
  it("'Un día menos esta semana': quita la sesión y baja la meta en 1", () => {
    const before = base();
    const r = ok(applyPlanEdit(before, { kind: "remove", index: 3, mode: "fewer" }, ctx));
    expect(r.sessions).toEqual([before[0], before[1], before[2], before[4], before[5]]);
    expect(r.targetDelta).toBe(-1);
    expect(r.index).toBeNull();
  });

  it("'Reubícala': quita la sesión y la meta no cambia", () => {
    const r = ok(applyPlanEdit(base(), { kind: "remove", index: 4, mode: "relocate" }, ctx));
    expect(r.sessions).toHaveLength(5);
    expect(r.sessions.some((s) => s.date === D(5))).toBe(false);
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBeNull();
  });

  it("se puede quitar una sesión pendiente de hoy", () => {
    expect(ok(applyPlanEdit(base(), { kind: "remove", index: 2, mode: "fewer" }, ctx)).sessions).toHaveLength(5);
  });

  it("quitar la única sesión deja la semana vacía", () => {
    const r = ok(applyPlanEdit([session(D(4))], { kind: "remove", index: 0, mode: "fewer" }, ctx));
    expect(r.sessions).toEqual([]);
  });

  it("no se pueden quitar sesiones pasadas (hechas, omitidas ni pendientes olvidadas)", () => {
    const sessions = [...base(), session(D(1))];
    for (const index of [0, 1, 6]) {
      expect(errorOf(applyPlanEdit(sessions, { kind: "remove", index, mode: "fewer" }, ctx)), `índice ${index}`).toBe("not_removable");
    }
  });

  it("no se puede quitar una sesión hecha u omitida de hoy en adelante", () => {
    const sessions = [session(TODAY, { status: "done" }), session(D(5), { status: "skipped" })];
    expect(errorOf(applyPlanEdit(sessions, { kind: "remove", index: 0, mode: "relocate" }, ctx))).toBe("not_removable");
    expect(errorOf(applyPlanEdit(sessions, { kind: "remove", index: 1, mode: "relocate" }, ctx))).toBe("not_removable");
  });
});

describe("applyPlanEdit — la meta cuenta días, no sesiones (ADR 0018 §4)", () => {
  const add = (date: string): PlanEdit => ({ kind: "add", session: { date, sportId: "tennis", durationMin: 60, intensity: "moderate" } });

  it("agregar una segunda sesión en un día que ya tiene una no sube la meta", () => {
    expect(ok(applyPlanEdit(base(), add(D(4)), ctx)).targetDelta).toBe(0);
    expect(ok(applyPlanEdit(base(), add(TODAY), ctx)).targetDelta).toBe(0);
  });

  it("agregar en un día con solo una omitida o movida sí sube la meta", () => {
    const sessions = [session(D(5), { status: "skipped" }), session(D(6), { status: "moved" })];
    expect(ok(applyPlanEdit(sessions, add(D(5)), ctx)).targetDelta).toBe(1);
    expect(ok(applyPlanEdit(sessions, add(D(6)), ctx)).targetDelta).toBe(1);
  });

  it("quitar una de dos sesiones del mismo día no cambia la meta, con cualquier modo", () => {
    const sessions = [session(D(4)), session(D(4), { sportId: "tennis" }), session(D(6))];
    expect(ok(applyPlanEdit(sessions, { kind: "remove", index: 0, mode: "fewer" }, ctx)).targetDelta).toBe(0);
    expect(ok(applyPlanEdit(sessions, { kind: "remove", index: 1, mode: "relocate" }, ctx)).targetDelta).toBe(0);
  });

  it("solo copia los campos conocidos (datos que llegan desde JSON)", () => {
    const junk = { kind: "add", session: { date: D(6), sportId: "tennis", durationMin: 60, intensity: "moderate", purpose: "long", status: "done" } } as unknown as PlanEdit;
    expect(ok(applyPlanEdit([], junk, ctx)).sessions[0]).toEqual({ date: D(6), sportId: "tennis", durationMin: 60, intensity: "moderate", status: "pending", editedByUser: true });
    const junkUpdate = { kind: "update", index: 0, changes: { durationMin: 30, purpose: "long", editedByUser: false } } as unknown as PlanEdit;
    expect(ok(applyPlanEdit([session(D(6))], junkUpdate, ctx)).sessions[0]).toEqual({ date: D(6), sportId: "swimming", durationMin: 30, intensity: "moderate", status: "pending", editedByUser: true });
  });
});

describe("applyPlanEdit — add", () => {
  const add = (date: string): PlanEdit => ({ kind: "add", session: { date, sportId: "tennis", durationMin: 60, intensity: "moderate" } });

  it("agregar de hoy en adelante es extra: queda pendiente, editada y la meta sube en 1", () => {
    const before = base();
    const r = ok(applyPlanEdit(before, add(D(6)), ctx));
    expect(r.sessions).toHaveLength(before.length + 1);
    expect(r.sessions.slice(0, before.length)).toEqual(before);
    expect(r.sessions.at(-1)).toEqual({ date: D(6), sportId: "tennis", durationMin: 60, intensity: "moderate", status: "pending", editedByUser: true });
    expect(r.targetDelta).toBe(1);
    expect(r.index).toBe(before.length);
  });

  it("agregar hoy (sin otra sesión hoy) también es extra (pendiente, +1)", () => {
    const r = ok(applyPlanEdit(base().filter((s) => s.date !== TODAY), add(TODAY), ctx));
    expect(r.sessions.at(-1)).toMatchObject({ date: TODAY, status: "pending", editedByUser: true });
    expect(r.targetDelta).toBe(1);
  });

  it("agregar en un día pasado es un hecho: queda hecha, editada y cuenta para la meta (0)", () => {
    const r = ok(applyPlanEdit(base(), add(D(1)), ctx));
    expect(r.sessions.at(-1)).toEqual({ date: D(1), sportId: "tennis", durationMin: 60, intensity: "moderate", status: "done", editedByUser: true });
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBe(6);
  });

  it("agregar el lunes (primer día de la semana) en una semana vacía", () => {
    const r = ok(applyPlanEdit([], add(MON), ctx));
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]).toMatchObject({ date: MON, status: "done" });
    expect(r.index).toBe(0);
  });

  it("la sesión agregada no tiene purpose", () => {
    const r = ok(applyPlanEdit(base(), add(D(6)), ctx));
    expect(Object.hasOwn(r.sessions.at(-1)!, "purpose")).toBe(false);
  });

  it("no agrega fuera de la semana", () => {
    expect(errorOf(applyPlanEdit(base(), add(NEXT_MON), ctx))).toBe("outside_week");
    expect(errorOf(applyPlanEdit(base(), add(PREV_SUN), ctx))).toBe("outside_week");
  });

  it("acepta cualquier día de la semana", () => {
    for (const d of WEEK) expect(applyPlanEdit(base(), add(d), ctx).ok, d).toBe(true);
  });
});

describe("applyPlanEdit — add con done: 'ya la hice, fuera del plan'", () => {
  const addDone = (date: string): PlanEdit => ({ kind: "add", session: { date, sportId: "tennis", durationMin: 60, intensity: "moderate" }, done: true });
  const doneOn = (date: string): PlannedSession => ({ date, sportId: "tennis", durationMin: 60, intensity: "moderate", status: "done", editedByUser: true });

  it("hoy, sin otra sesión ese día: queda hecha y editada, y la meta no sube (es un hecho, no un extra)", () => {
    const before = base().filter((s) => s.date !== TODAY);
    const r = ok(applyPlanEdit(before, addDone(TODAY), ctx));
    expect(r.sessions).toEqual([...before, doneOn(TODAY)]);
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBe(before.length);
  });

  it("hoy, con una pendiente ese día: la pendiente queda igual y la entrada no se modifica", () => {
    const input = base();
    const snapshot = structuredClone(input);
    const r = ok(applyPlanEdit(input, addDone(TODAY), ctx));
    expect(r.sessions).toEqual([...snapshot, doneOn(TODAY)]); // la pendiente de hoy (índice 2) sigue pendiente
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBe(snapshot.length);
    expect(input).toEqual(snapshot);
  });

  it("en un día pasado de la semana: igual que sin done (hecha, meta sin cambio)", () => {
    const { done: _done, ...withoutDone } = addDone(D(1)) as Extract<PlanEdit, { kind: "add" }>;
    const r = ok(applyPlanEdit(base(), addDone(D(1)), ctx));
    expect(r.sessions.at(-1)).toEqual(doneOn(D(1)));
    expect(r.targetDelta).toBe(0);
    expect(r).toEqual(applyPlanEdit(base(), withoutDone, ctx));
  });

  it("en un día futuro de la semana es inválido: todavía no la puedes haber hecho", () => {
    // Mañana y el domingo: los dos bordes de lo que queda de semana.
    for (const d of [D(3), D(6)]) expect(errorOf(applyPlanEdit(base(), addDone(d), ctx)), d).toBe("invalid_status");
  });

  it("fuera de la semana sigue siendo 'outside_week', antes o después", () => {
    for (const d of [PREV_SUN, NEXT_MON]) expect(errorOf(applyPlanEdit(base(), addDone(d), ctx)), d).toBe("outside_week");
  });
});

describe("unacceptedWarnings", () => {
  const warn = (extra: Partial<PlanCheck> = {}): PlanCheck => ({ rule: "x", message: "m", level: "warn", ...extra });
  const validation = (warnings: PlanCheck[], extra: Partial<PlanValidationV2> = {}): PlanValidationV2 => ({
    ok: warnings.length === 0, blocks: [], warnings, notices: [], ...extra,
  });
  const sessions = [
    session(D(2), { editedByUser: true }), // 0 · tuya
    session(D(4)), // 1 · del motor
    session(D(5), { editedByUser: true }), // 2 · tuya
    session(D(6), { editedByUser: false }), // 3 · explícitamente no editada
  ];

  it("sin advertencias devuelve []", () => {
    expect(unacceptedWarnings(validation([]), sessions)).toEqual([]);
  });

  it("una advertencia de una sesión tuya (sessionIndex) está aceptada", () => {
    expect(unacceptedWarnings(validation([warn({ sessionIndex: 0 })]), sessions)).toEqual([]);
  });

  it("una advertencia de una sesión del motor no está aceptada", () => {
    const w = warn({ sessionIndex: 1 });
    expect(unacceptedWarnings(validation([w]), sessions)).toEqual([w]);
  });

  it("editedByUser: false no cuenta como tuya", () => {
    const w = warn({ sessionIndex: 3 });
    expect(unacceptedWarnings(validation([w]), sessions)).toEqual([w]);
  });

  it("una advertencia global está aceptada solo si todas sus sesiones son tuyas", () => {
    const mineOnly = warn({ rule: "hard_back_to_back", sessionIndexes: [0, 2] });
    const mixed = warn({ rule: "hard_back_to_back", sessionIndexes: [0, 1] });
    expect(unacceptedWarnings(validation([mineOnly, mixed]), sessions)).toEqual([mixed]);
  });

  it("una advertencia que no dice qué sesiones la causan es nueva (no aceptada)", () => {
    const noIdx = warn({ rule: "too_many_hard" });
    const emptyIdx = warn({ rule: "too_many_hard", sessionIndexes: [] });
    expect(unacceptedWarnings(validation([noIdx, emptyIdx]), sessions)).toEqual([noIdx, emptyIdx]);
  });

  it("sessionIndexes tiene prioridad sobre sessionIndex", () => {
    expect(unacceptedWarnings(validation([warn({ sessionIndexes: [0], sessionIndex: 1 })]), sessions)).toEqual([]);
    const w = warn({ sessionIndexes: [1], sessionIndex: 0 });
    expect(unacceptedWarnings(validation([w]), sessions)).toEqual([w]);
  });

  it("un índice que no existe no cuenta como tuyo", () => {
    const w = warn({ sessionIndexes: [0, 99] });
    expect(unacceptedWarnings(validation([w]), sessions)).toEqual([w]);
  });

  it("solo devuelve advertencias: ignora bloqueos y avisos", () => {
    const v = validation([], {
      ok: false,
      blocks: [{ rule: "away_from_home", message: "m", level: "block", sessionIndex: 1 }],
      notices: [{ rule: "extra_hard", message: "m", level: "info" }],
    });
    expect(unacceptedWarnings(v, sessions)).toEqual([]);
  });

  it("conserva el orden de las advertencias no aceptadas", () => {
    const a = warn({ rule: "a", sessionIndex: 1 });
    const b = warn({ rule: "b", sessionIndex: 0 });
    const c = warn({ rule: "c" });
    expect(unacceptedWarnings(validation([a, b, c]), sessions)).toEqual([a, c]);
  });

  it("con validatePlanV2: dos exigentes tuyas seguidas se toleran; una tuya pegada a una del motor no", () => {
    const pc: PlanContextV2 = { weekStart: MON, fromDate: TODAY, availableDates: WEEK };
    const both = [session(D(3), { intensity: "hard", editedByUser: true }), session(D(4), { intensity: "hard", editedByUser: true }), session(D(6))];
    expect(unacceptedWarnings(validatePlanV2(both, pc), both)).toEqual([]);

    const mixed = [session(D(3), { intensity: "hard", editedByUser: true }), session(D(4), { intensity: "hard" }), session(D(6))];
    expect(unacceptedWarnings(validatePlanV2(mixed, pc), mixed).map((w) => w.rule)).toContain("hard_back_to_back");
  });
});

describe("alternativeFor", () => {
  const pc = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({ weekStart: MON, fromDate: TODAY, availableDates: WEEK, ...extra });
  const involves = (w: PlanCheck, index: number) =>
    (w.sessionIndexes ?? (w.sessionIndex !== undefined ? [w.sessionIndex] : [])).includes(index);
  const warningFor = (sessions: PlannedSession[], c: PlanContextV2, rule: string, index: number) => {
    const w = validatePlanV2(sessions, c).warnings.find((x) => x.rule === rule && involves(x, index));
    if (!w) throw new Error(`no se generó ${rule} para la sesión ${index}`);
    return w;
  };
  const applyAlt = (sessions: PlannedSession[], index: number, changes: SessionChanges) =>
    sessions.map((s, i) => (i === index ? { ...s, ...changes } : s));

  describe("exigente → moderada", () => {
    it("hard_back_to_back con la sesión exigente propone moderada", () => {
      const sessions = [session(D(3), { intensity: "hard", editedByUser: true }), session(D(4), { intensity: "hard" }), session(D(6))];
      const w = warningFor(sessions, pc(), "hard_back_to_back", 0);
      expect(alternativeFor(w, sessions, pc(), 0)).toEqual({ intensity: "moderate" });
    });

    it("no_hard_day propone moderada y aplicarla elimina la advertencia de esa sesión", () => {
      const c = pc({ noHardDates: [D(4)] });
      const sessions = [session(D(2)), session(D(4), { intensity: "hard", editedByUser: true }), session(D(6))];
      const w = warningFor(sessions, c, "no_hard_day", 1);
      const alt = alternativeFor(w, sessions, c, 1);
      expect(alt).toEqual({ intensity: "moderate" });
      const after = validatePlanV2(applyAlt(sessions, 1, alt!), c);
      expect(after.warnings.filter((x) => x.rule === "no_hard_day" && involves(x, 1))).toEqual([]);
    });
  });

  describe("session_spike → el tope redondeado a múltiplo de 5 (ADR 0026)", () => {
    it("propone el tope (+10%) redondeado hacia abajo a múltiplo de 5", () => {
      const c = pc({ recentMaxMin: { swimming: 55 } });
      const sessions = [session(D(4), { durationMin: 90, editedByUser: true })];
      const w = warningFor(sessions, c, "session_spike", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ durationMin: 60 });
    });

    it("usa el máximo del deporte de esa sesión", () => {
      const c = pc({ recentMaxMin: { swimming: 30, tennis: 40 } });
      const sessions = [session(D(3)), session(D(5), { sportId: "tennis", durationMin: 120 })];
      const w = warningFor(sessions, c, "session_spike", 1);
      expect(alternativeFor(w, sessions, c, 1)).toEqual({ durationMin: 40 });
    });

    it.each([[40, 40], [37, 40], [46, 50], [9, 9], [3, 3]])("máximo %d → propone %d", (max, expected) => {
      const c = pc({ recentMaxMin: { running: max } });
      const sessions = [session(D(4), { sportId: "running", durationMin: 90, editedByUser: true })];
      const w = warningFor(sessions, c, "session_spike", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ durationMin: expected });
    });

    it("aplicar la alternativa elimina la advertencia de esa sesión", () => {
      const c = pc({ recentMaxMin: { swimming: 47 } });
      const sessions = [session(D(2)), session(D(4), { durationMin: 120, editedByUser: true })];
      const w = warningFor(sessions, c, "session_spike", 1);
      const alt = alternativeFor(w, sessions, c, 1);
      expect(alt).not.toBeNull();
      const after = validatePlanV2(applyAlt(sessions, 1, alt!), c);
      expect(after.warnings.filter((x) => x.rule === "session_spike" && involves(x, 1))).toEqual([]);
    });
  });

  describe("date_not_available → el día disponible libre más cercano", () => {
    it("elige el día disponible más cercano", () => {
      const c = pc({ availableDates: [D(2), D(5), D(6)] });
      const sessions = [session(D(4))];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ date: D(5) });
    });

    it("en empate elige el más temprano", () => {
      const c = pc({ availableDates: [D(3), D(5)] });
      const sessions = [session(D(4))];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ date: D(3) });
    });

    it("salta días con otra sesión activa (pendiente o hecha)", () => {
      const c = pc({ availableDates: [TODAY, D(3), D(5), D(6)] });
      const sessions = [session(D(4)), session(D(3)), session(D(5)), session(TODAY, { status: "done" })];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ date: D(6) });
    });

    it("un día con una sesión omitida o movida cuenta como libre", () => {
      const c = pc({ availableDates: [D(5), D(6)] });
      const sessions = [session(D(4)), session(D(5), { status: "skipped" }), session(D(6), { status: "moved" })];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ date: D(5) });
    });

    it("no propone días anteriores a fromDate aunque estén más cerca", () => {
      const c = pc({ availableDates: [D(1), D(6)] });
      const sessions = [session(D(3))];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toEqual({ date: D(6) });
    });

    it("no propone días fuera de la semana", () => {
      const c = pc({ availableDates: [NEXT_MON, D(8)] });
      const sessions = [session(D(6))];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toBeNull();
    });

    it("sin días disponibles libres devuelve null", () => {
      const c = pc({ availableDates: [D(5)] });
      const sessions = [session(D(4)), session(D(5))];
      const w = warningFor(sessions, c, "date_not_available", 0);
      expect(alternativeFor(w, sessions, c, 0)).toBeNull();
      expect(alternativeFor(w, [session(D(4))], pc({ availableDates: [] }), 0)).toBeNull();
    });

    it("aplicar la alternativa elimina la advertencia de esa sesión", () => {
      const c = pc({ availableDates: [D(2), D(3), D(6)] });
      const sessions = [session(D(2)), session(D(5), { editedByUser: true })];
      const w = warningFor(sessions, c, "date_not_available", 1);
      const alt = alternativeFor(w, sessions, c, 1);
      expect(alt).not.toBeNull();
      const after = validatePlanV2(applyAlt(sessions, 1, alt!), c);
      expect(after.warnings.filter((x) => x.rule === "date_not_available" && involves(x, 1))).toEqual([]);
    });
  });

  it("date_not_available no propone un día que crea un bloqueo o una advertencia nueva en esa sesión", () => {
    // Viernes: fuera de casa sin piscina y día cargado. Sábado: libre y sin problemas, pero más lejos.
    const c = pc({ availableDates: [D(4), D(6)], awayDates: [D(4)], placeBoundSports: ["swimming"], noHardDates: [D(4)] });
    const sessions = [session(D(3), { intensity: "hard", editedByUser: true })];
    const w = warningFor(sessions, c, "date_not_available", 0);
    expect(alternativeFor(w, sessions, c, 0)).toEqual({ date: D(6) });
  });

  it("date_not_available no propone un día pegado a otra exigente", () => {
    const c = pc({ availableDates: [D(4), D(6)] });
    const sessions = [session(D(3), { intensity: "hard", editedByUser: true }), session(D(5), { intensity: "hard" })];
    const w = warningFor(sessions, c, "date_not_available", 0);
    expect(alternativeFor(w, sessions, c, 0)).toBeNull();
  });

  it("aplicar cualquier alternativa no deja bloqueos ni advertencias en esa sesión", () => {
    const c = pc({ availableDates: [D(4), D(5), D(6)], noHardDates: [D(3)], recentMaxMin: { swimming: 40 } });
    const sessions = [session(D(3), { intensity: "hard", durationMin: 60, editedByUser: true }), session(D(6))];
    for (const w of validatePlanV2(sessions, c).warnings.filter((x) => involves(x, 0))) {
      const alt = alternativeFor(w, sessions, c, 0);
      if (!alt) continue;
      const r = validatePlanV2(applyAlt(sessions, 0, alt), c);
      expect([...r.blocks, ...r.warnings].filter((x) => involves(x, 0) && x.rule === w.rule), w.rule).toEqual([]);
      expect(r.blocks.filter((x) => involves(x, 0)), w.rule).toEqual([]);
    }
  });

  it("para otras reglas no hay alternativa segura (null)", () => {
    const sessions = [session(D(3), { intensity: "hard" })];
    for (const rule of ["not_enough_rest_days", "too_much_in_one_day", "too_many_hard", "regla_desconocida"]) {
      const w: PlanCheck = { rule, message: "m", level: "warn", sessionIndexes: [0] };
      expect(alternativeFor(w, sessions, pc(), 0), rule).toBeNull();
    }
  });

  it("no modifica las sesiones de entrada", () => {
    const c = pc({ availableDates: [D(5)], recentMaxMin: { swimming: 40 } });
    const sessions = [session(D(4), { durationMin: 90 })];
    const snapshot = structuredClone(sessions);
    for (const w of validatePlanV2(sessions, c).warnings) alternativeFor(w, sessions, c, 0);
    expect(sessions).toEqual(snapshot);
  });
});

describe("effectiveTargetDays", () => {
  it("sin ajuste devuelve la meta del perfil", () => {
    expect(effectiveTargetDays(4, 0)).toBe(4);
  });

  it("suma el ajuste de la semana", () => {
    expect(effectiveTargetDays(4, -1)).toBe(3);
    expect(effectiveTargetDays(4, 1)).toBe(5);
    expect(effectiveTargetDays(3, 2)).toBe(5);
  });

  it("nunca baja de 0", () => {
    expect(effectiveTargetDays(0, -1)).toBe(0);
    expect(effectiveTargetDays(1, -3)).toBe(0);
  });

  it("nunca supera 7", () => {
    expect(effectiveTargetDays(7, 1)).toBe(7);
    expect(effectiveTargetDays(6, 3)).toBe(7);
  });

  it("una meta del perfil fuera de rango se recorta a [0, 7]", () => {
    expect(effectiveTargetDays(10, 0)).toBe(7);
    expect(effectiveTargetDays(-2, 0)).toBe(0);
    expect(effectiveTargetDays(Number.POSITIVE_INFINITY, 0)).toBe(7);
    expect(effectiveTargetDays(Number.NEGATIVE_INFINITY, 0)).toBe(0);
  });

  it("un ajuste no finito se trata como 0", () => {
    expect(effectiveTargetDays(4, Number.NaN)).toBe(4);
    expect(effectiveTargetDays(4, Number.POSITIVE_INFINITY)).toBe(4);
    expect(effectiveTargetDays(4, Number.NEGATIVE_INFINITY)).toBe(4);
  });

  it("siempre devuelve un entero entre 0 y 7", () => {
    for (const b of [-3, 0, 2.5, 4, 7, 9]) {
      for (const a of [-8, -1, 0, 0.4, 1, 8]) {
        const r = effectiveTargetDays(b, a);
        expect(Number.isInteger(r), `${b}, ${a}`).toBe(true);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(7);
      }
    }
  });
});

describe("edit — exportaciones (meta acotada y liberar bloqueadas)", () => {
  it("index.ts re-exporta nextTargetAdjust y releaseBlockedEdits", () => {
    expect(typeof core.nextTargetAdjust).toBe("function");
    expect(typeof core.releaseBlockedEdits).toBe("function");
  });
});

describe("nextTargetAdjust — ajuste de la semana guardado ya acotado (ADR 0018 §4)", () => {
  it("sin ajuste previo, agregar sube el ajuste en 1", () => {
    expect(nextTargetAdjust(3, 0, 1)).toBe(1);
  });

  it("quitar después de agregar vuelve el ajuste a 0", () => {
    expect(nextTargetAdjust(3, 1, -1)).toBe(0);
  });

  it("un delta 0 deja el ajuste igual si está dentro del rango", () => {
    expect(nextTargetAdjust(3, 2, 0)).toBe(2);
    expect(nextTargetAdjust(4, -2, 0)).toBe(-2);
  });

  it("con la meta del perfil en 7 no sube más: el ajuste queda en 0", () => {
    expect(nextTargetAdjust(7, 0, 1)).toBe(0);
  });

  it("con la meta del perfil en 0 no baja más: el ajuste queda en 0", () => {
    expect(nextTargetAdjust(0, 0, -1)).toBe(0);
  });

  it("si la meta ya está en 7, otro +1 no acumula", () => {
    expect(nextTargetAdjust(3, 4, 1)).toBe(4);
  });

  it("si la meta ya está en 0, otro −1 no acumula", () => {
    expect(nextTargetAdjust(3, -3, -1)).toBe(-3);
  });

  it("un −1 después de varios +1 por sobre 7 se nota de inmediato (no se pierde)", () => {
    let adjust = 0;
    for (let i = 0; i < 5; i++) adjust = nextTargetAdjust(5, adjust, 1);
    expect(adjust).toBe(2);
    expect(effectiveTargetDays(5, adjust)).toBe(7);
    adjust = nextTargetAdjust(5, adjust, -1);
    expect(effectiveTargetDays(5, adjust)).toBe(6);
  });

  it("un ajuste viejo fuera de rango para la meta actual se acota antes de aplicar el delta", () => {
    // El perfil subió a 5 con un ajuste de +4 guardado: la meta vigente es 7 (ajuste efectivo +2).
    // Quitar un día la baja a 6: el −1 se nota (ADR 0018 §4).
    expect(nextTargetAdjust(5, 4, -1)).toBe(1);
    expect(effectiveTargetDays(5, nextTargetAdjust(5, 4, -1))).toBe(6);
  });

  it("una meta del perfil fuera de rango se recorta antes de calcular", () => {
    expect(nextTargetAdjust(10, 0, -1)).toBe(-1); // perfil 10 → 7; 7 − 1 = 6
    expect(nextTargetAdjust(-2, 0, 1)).toBe(1); // perfil −2 → 0; 0 + 1 = 1
    expect(nextTargetAdjust(Number.POSITIVE_INFINITY, 0, 1)).toBe(0);
  });

  it("un delta no finito se trata como 0", () => {
    expect(nextTargetAdjust(3, 1, Number.NaN)).toBe(1);
    expect(nextTargetAdjust(3, 1, Number.POSITIVE_INFINITY)).toBe(1);
    expect(nextTargetAdjust(3, 1, Number.NEGATIVE_INFINITY)).toBe(1);
  });

  it("un ajuste previo no finito se trata como 0", () => {
    expect(nextTargetAdjust(3, Number.NaN, 1)).toBe(1);
    expect(nextTargetAdjust(3, Number.POSITIVE_INFINITY, 1)).toBe(1);
    expect(nextTargetAdjust(3, Number.NEGATIVE_INFINITY, -1)).toBe(-1);
  });

  it("siempre devuelve un entero entre −7 y 7, y la meta del perfil (acotada) más el ajuste queda entre 0 y 7", () => {
    for (const b of [-3, 0, 1, 2.5, 4, 7, 9]) {
      for (const a of [-9, -7, -1, 0, 1, 3, 7, 9]) {
        for (const d of [-1, 0, 1]) {
          const r = nextTargetAdjust(b, a, d);
          const clampedBase = effectiveTargetDays(b, 0);
          expect(Number.isInteger(r), `${b}, ${a}, ${d}`).toBe(true);
          expect(r).toBeGreaterThanOrEqual(-7);
          expect(r).toBeLessThanOrEqual(7);
          expect(clampedBase + r, `${b}, ${a}, ${d}`).toBeGreaterThanOrEqual(0);
          expect(clampedBase + r, `${b}, ${a}, ${d}`).toBeLessThanOrEqual(7);
          // Lo guardado se acota primero (meta vigente) y después se aplica el delta: un −1 siempre se nota.
          const currentTarget = effectiveTargetDays(clampedBase, a);
          expect(clampedBase + r, `${b}, ${a}, ${d}`).toBe(Math.min(7, Math.max(0, currentTarget + d)));
        }
      }
    }
  });
});

describe("releaseBlockedEdits — al replanificar, tus sesiones bloqueadas vuelven al motor (ADR 0018)", () => {
  const pc = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({ weekStart: MON, fromDate: TODAY, availableDates: WEEK, ...extra });
  // Viernes fuera de casa y sin piscina: la natación ahí es un bloqueo (away_from_home).
  const awayFri = pc({ awayDates: [D(4)], placeBoundSports: ["swimming"] });

  it("libera una sesión tuya pendiente en un día fuera de casa sin piscina", () => {
    const sessions = [session(D(2), { sportId: "tennis" }), session(D(4), { editedByUser: true }), session(D(6))];
    const r = releaseBlockedEdits(sessions, awayFri);
    expect(r.released).toEqual([sessions[1]]);
    expect(r.kept).toEqual([sessions[0], sessions[2]]);
  });

  it("devuelve las mismas referencias de objeto, sin copiar", () => {
    const sessions = [session(D(2), { sportId: "tennis" }), session(D(4), { editedByUser: true }), session(D(6))];
    const r = releaseBlockedEdits(sessions, awayFri);
    expect(r.released[0]).toBe(sessions[1]);
    expect(r.kept[0]).toBe(sessions[0]);
    expect(r.kept[1]).toBe(sessions[2]);
  });

  it("una sesión del motor bloqueada no se libera (no es tuya)", () => {
    for (const s of [session(D(4)), session(D(4), { editedByUser: false })]) {
      const r = releaseBlockedEdits([s], awayFri);
      expect(r.released).toEqual([]);
      expect(r.kept).toEqual([s]);
    }
  });

  it("una sesión tuya hecha en un día bloqueado no se libera", () => {
    const sessions = [session(TODAY, { status: "done", editedByUser: true })];
    const r = releaseBlockedEdits(sessions, pc({ awayDates: [TODAY], placeBoundSports: ["swimming"] }));
    expect(r.released).toEqual([]);
    expect(r.kept).toEqual(sessions);
  });

  it("una sesión tuya de un día pasado no se libera, aunque esté pendiente u omitida", () => {
    const c = pc({ awayDates: [D(0), D(1)], placeBoundSports: ["swimming"] });
    const sessions = [session(D(0), { editedByUser: true }), session(D(1), { status: "skipped", editedByUser: true })];
    const r = releaseBlockedEdits(sessions, c);
    expect(r.released).toEqual([]);
    expect(r.kept).toEqual(sessions);
  });

  it("libera una sesión tuya pendiente de hoy (hoy cuenta como de hoy en adelante)", () => {
    const sessions = [session(TODAY, { editedByUser: true })];
    const r = releaseBlockedEdits(sessions, pc({ awayDates: [TODAY], placeBoundSports: ["swimming"] }));
    expect(r.released).toEqual(sessions);
    expect(r.kept).toEqual([]);
  });

  it("si el deporte está permitido ese día fuera de casa, no hay bloqueo y se conserva", () => {
    const c = pc({ awayDates: [D(4)], placeBoundSports: ["swimming"], awayAllowedSports: { [D(4)]: ["swimming"] } });
    const sessions = [session(D(4), { editedByUser: true })];
    const r = releaseBlockedEdits(sessions, c);
    expect(r.released).toEqual([]);
    expect(r.kept).toEqual(sessions);
  });

  it("una sesión tuya con solo advertencias (día no disponible, día cargado) se conserva", () => {
    const c = pc({ availableDates: [D(2), D(6)], noHardDates: [D(4)] });
    const sessions = [session(D(4), { intensity: "hard", editedByUser: true }), session(D(6))];
    const v = validatePlanV2(sessions, c);
    expect(v.blocks).toEqual([]);
    expect(v.warnings.map((w) => w.rule)).toEqual(expect.arrayContaining(["date_not_available", "no_hard_day"]));
    const r = releaseBlockedEdits(sessions, c);
    expect(r.released).toEqual([]);
    expect(r.kept).toEqual(sessions);
  });

  it("sin bloqueos conserva todo y no libera nada", () => {
    const sessions = base();
    const r = releaseBlockedEdits(sessions, pc());
    expect(r.released).toEqual([]);
    expect(r.kept).toHaveLength(sessions.length);
    r.kept.forEach((s, i) => expect(s).toBe(sessions[i]));
  });

  it("una semana vacía devuelve dos listas vacías", () => {
    expect(releaseBlockedEdits([], awayFri)).toEqual({ kept: [], released: [] });
  });

  it("dos sesiones tuyas pendientes el mismo día que suman más de 180 minutos se liberan ambas (too_much_in_one_day)", () => {
    const sessions = [
      session(D(2), { sportId: "tennis" }),
      session(D(5), { durationMin: 100, editedByUser: true }),
      session(D(5), { sportId: "tennis", durationMin: 100, editedByUser: true }),
    ];
    expect(validatePlanV2(sessions, pc()).blocks.map((b) => b.rule)).toContain("too_much_in_one_day");
    const r = releaseBlockedEdits(sessions, pc());
    expect(r.released).toEqual([sessions[1], sessions[2]]);
    expect(r.kept).toEqual([sessions[0]]);
  });

  it("en un día sobrecargado con una sesión tuya y una del motor, solo se libera la tuya", () => {
    const sessions = [session(D(5), { durationMin: 100 }), session(D(5), { sportId: "tennis", durationMin: 100, editedByUser: true })];
    const r = releaseBlockedEdits(sessions, pc());
    expect(r.released).toEqual([sessions[1]]);
    expect(r.kept).toEqual([sessions[0]]);
  });

  it("conserva el orden relativo en ambas listas", () => {
    const c = pc({ awayDates: [D(3), D(5)], placeBoundSports: ["swimming"] });
    const sessions = [
      session(D(6), { sportId: "tennis" }), // 0 · se conserva
      session(D(5), { editedByUser: true }), // 1 · se libera
      session(D(0), { status: "done" }), // 2 · se conserva
      session(D(3), { editedByUser: true, durationMin: 30 }), // 3 · se libera
      session(D(2), { sportId: "tennis", editedByUser: true }), // 4 · se conserva
    ];
    const r = releaseBlockedEdits(sessions, c);
    expect(r.released).toEqual([sessions[1], sessions[3]]);
    expect(r.kept).toEqual([sessions[0], sessions[2], sessions[4]]);
  });

  it("no modifica el arreglo de entrada ni sus sesiones", () => {
    const sessions = [session(D(2), { sportId: "tennis" }), session(D(4), { editedByUser: true }), session(D(6))];
    const snapshot = structuredClone(sessions);
    const r = releaseBlockedEdits(sessions, awayFri);
    expect(sessions).toEqual(snapshot);
    expect(r.kept).not.toBe(sessions);
  });
});

describe("firstWeekTargetDays — primera semana a medias (ADR 0029)", () => {
  // 2026-12-21 es lunes.
  it("si partes el lunes, la meta es la completa", () => {
    for (let t = 1; t <= 7; t++) expect(firstWeekTargetDays(t, "2026-12-21")).toBe(t);
  });

  it("con meta 3 baja según los días que quedan, contando el que partes", () => {
    const byDay = [21, 22, 23, 24, 25, 26, 27].map((d) => firstWeekTargetDays(3, `2026-12-${d}`));
    expect(byDay).toEqual([3, 3, 2, 2, 1, 1, 1]);
  });

  it("siempre queda entre 1 y los días que quedan, y nunca sobre la meta", () => {
    for (let t = 1; t <= 7; t++) {
      for (let i = 0; i < 7; i++) {
        const r = firstWeekTargetDays(t, `2026-12-${21 + i}`);
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(Math.min(t, 7 - i));
      }
    }
  });

  it("sin fecha válida usa la meta completa; meta 0 sigue en 0", () => {
    expect(firstWeekTargetDays(3, null)).toBe(3);
    expect(firstWeekTargetDays(3, "no-es-fecha")).toBe(3);
    expect(firstWeekTargetDays(0, "2026-12-24")).toBe(0);
  });
});

describe("weekTargetsOf", () => {
  it("la primera semana lleva su propia meta y las demás quedan sin entrada", () => {
    expect(weekTargetsOf(3, "2026-12-24", [])).toEqual({ "2026-12-21": 2 });
    expect(weekTargetsOf(3, "2026-12-21", [])).toEqual({});
    expect(weekTargetsOf(3, null, [])).toEqual({});
  });

  it("los ajustes se suman a la meta de su semana", () => {
    const adjusts = [
      { weekStart: "2026-12-21", adjust: 1 },
      { weekStart: "2026-12-28", adjust: -1 },
    ];
    expect(weekTargetsOf(3, "2026-12-24", adjusts)).toEqual({ "2026-12-21": 3, "2026-12-28": 2 });
    expect(weekTargetsOf(3, null, adjusts)).toEqual({ "2026-12-21": 4, "2026-12-28": 2 });
  });
});

describe("applyPlanEdit — editar la semana anterior", () => {
  // La semana editada es la de MON; hoy ya es martes de la semana siguiente.
  const pastCtx: EditCtx = { weekStart: MON, today: D(8) };

  it("marca hecha una pendiente que quedó sin marcar, sin volverla tuya", () => {
    const before = [session(D(4), { purpose: "base" }), session(D(6))];
    const r = ok(applyPlanEdit(before, update(0, { status: "done" }), pastCtx));
    expect(r.sessions).toEqual([{ ...before[0], status: "done" }, before[1]]);
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBe(0);
  });

  it("agregar una sesión, incluso el domingo, la deja hecha y no sube la meta", () => {
    const before = [session(D(4), { status: "done" })];
    const r = ok(applyPlanEdit(before, { kind: "add", session: { date: D(6), sportId: "tennis", durationMin: 60, intensity: "moderate" } }, pastCtx));
    expect(r.sessions).toEqual([
      before[0],
      { date: D(6), sportId: "tennis", durationMin: 60, intensity: "moderate", status: "done", editedByUser: true },
    ]);
    expect(r.targetDelta).toBe(0);
    expect(r.index).toBe(1);
  });

  it("no mueve una sesión a la semana actual, ni a un día pasado ni a hoy ni a uno futuro", () => {
    for (const date of [NEXT_MON, D(8), D(10)]) {
      expect(errorOf(applyPlanEdit([session(D(4))], update(0, { date }), pastCtx)), date).toBe("outside_week");
    }
  });

  it("no agrega una sesión en la semana actual", () => {
    const edit: PlanEdit = { kind: "add", session: { date: NEXT_MON, sportId: "tennis", durationMin: 60, intensity: "moderate" } };
    expect(errorOf(applyPlanEdit([], edit, pastCtx))).toBe("outside_week");
  });
});
