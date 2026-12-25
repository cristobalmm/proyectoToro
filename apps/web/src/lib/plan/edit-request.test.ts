import { describe, expect, it } from "vitest";
import type { PlannedSession } from "@coach/core";
import { editErrorMessage, logDirective, needsRegenerate, parseEditRequest } from "./edit-request";

const ALL = ["date", "sportId", "durationMin", "intensity"];
const ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TODAY = "2026-12-09";
const s = (extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date: "2026-12-10", sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending", ...extra,
});

describe("parseEditRequest", () => {
  it("acepta un update con cambios válidos", () => {
    expect(parseEditRequest({ kind: "update", sessionId: ID, changes: { durationMin: 30, intensity: "easy" } })).toEqual({
      ok: true,
      value: { kind: "update", sessionId: ID, changes: { durationMin: 30, intensity: "easy" } },
    });
  });

  it("descarta claves desconocidas en los cambios", () => {
    const r = parseEditRequest({ kind: "update", sessionId: ID, changes: { durationMin: 30, purpose: "long", editedByUser: false } });
    expect(r).toEqual({ ok: true, value: { kind: "update", sessionId: ID, changes: { durationMin: 30 } } });
  });

  it("rechaza un update sin cambios", () => {
    expect(parseEditRequest({ kind: "update", sessionId: ID, changes: {} }).ok).toBe(false);
  });

  it("rechaza ids, fechas, duraciones, intensidades y estados inválidos", () => {
    const bad = [
      { kind: "update", sessionId: "x", changes: { durationMin: 30 } },
      { kind: "update", sessionId: ID, changes: { date: "2026-13-01" } },
      { kind: "update", sessionId: ID, changes: { durationMin: 0 } },
      { kind: "update", sessionId: ID, changes: { durationMin: 301 } },
      { kind: "update", sessionId: ID, changes: { durationMin: 30.5 } },
      { kind: "update", sessionId: ID, changes: { intensity: "brutal" } },
      { kind: "update", sessionId: ID, changes: { status: "moved" } },
      { kind: "update", sessionId: ID, changes: { sportId: "" } },
      { kind: "update", sessionId: ID, changes: { sportId: "a".repeat(41) } },
      { kind: "remove", sessionId: ID, mode: "never" },
      { kind: "add", session: { date: "2026-12-10", sportId: "swimming", durationMin: 30 } },
      { kind: "nope" },
      null,
      "texto",
    ];
    for (const b of bad) expect(parseEditRequest(b).ok, JSON.stringify(b)).toBe(false);
  });

  it("acepta remove con sus dos modos y add completo", () => {
    expect(parseEditRequest({ kind: "remove", sessionId: ID, mode: "fewer" }).ok).toBe(true);
    expect(parseEditRequest({ kind: "remove", sessionId: ID, mode: "relocate" }).ok).toBe(true);
    expect(parseEditRequest({ kind: "add", session: { date: "2026-12-10", sportId: "tennis", durationMin: 60, intensity: "moderate", junk: 1 } })).toEqual({
      ok: true,
      value: { kind: "add", session: { date: "2026-12-10", sportId: "tennis", durationMin: 60, intensity: "moderate" } },
    });
  });
});

describe("editErrorMessage", () => {
  it("tiene un mensaje en español para cada error", () => {
    for (const e of ["index_out_of_range", "outside_week", "crosses_today", "invalid_status", "not_removable", "not_editable"] as const) {
      expect(editErrorMessage(e)).toMatch(/\S/);
    }
  });
});

describe("logDirective", () => {
  it("una sesión que pasa a hecha al editarla escribe su registro", () => {
    expect(logDirective(s({ date: "2026-12-08" }), s({ date: "2026-12-08", status: "done" }))).toEqual({ log: "write", logFields: ALL });
  });

  it("una sesión pasada agregada (hecha) escribe su registro", () => {
    expect(logDirective(undefined, s({ date: "2026-12-08", status: "done", editedByUser: true }))).toEqual({ log: "write", logFields: ALL });
  });

  it("corregir una sesión ya hecha corrige solo los campos que cambiaron (conserva la duración real)", () => {
    const done = s({ date: "2026-12-08", status: "done" });
    expect(logDirective(done, { ...done, durationMin: 60, editedByUser: true })).toEqual({ log: "write", logFields: ["durationMin"] });
    expect(logDirective(done, { ...done, sportId: "tennis", editedByUser: true })).toEqual({ log: "write", logFields: ["sportId"] });
    expect(logDirective(done, { ...done, intensity: "hard", editedByUser: true })).toEqual({ log: "write", logFields: ["intensity"] });
    expect(logDirective(done, { ...done, date: "2026-12-07", sportId: "tennis", editedByUser: true })).toEqual({ log: "write", logFields: ["date", "sportId"] });
  });

  it("una hecha que no cambió no toca su registro (conserva lo que registraste con detalle)", () => {
    const done = s({ date: "2026-12-08", status: "done" });
    expect(logDirective(done, { ...done })).toBeUndefined();
  });

  it("una hecha que deja de estarlo borra su registro", () => {
    const done = s({ date: "2026-12-08", status: "done" });
    expect(logDirective(done, { ...done, status: "skipped" })).toEqual({ log: "clear" });
  });

  it("las sesiones que no están ni estaban hechas no tocan registros", () => {
    expect(logDirective(s(), { ...s(), durationMin: 30, editedByUser: true })).toBeUndefined();
    expect(logDirective(undefined, s())).toBeUndefined();
  });
});

describe("needsRegenerate", () => {
  it("editar un día pasado rearma lo que arma el motor desde hoy (cambiaron los hechos)", () => {
    expect(needsRegenerate({ kind: "update", sessionId: ID, changes: { status: "done" } }, s({ date: "2026-12-08" }), TODAY)).toBe(true);
    expect(needsRegenerate({ kind: "add", session: { date: "2026-12-07", sportId: "swimming", durationMin: 30, intensity: "easy" } }, undefined, TODAY)).toBe(true);
  });

  it("'reubícala' rearma; 'un día menos' no", () => {
    expect(needsRegenerate({ kind: "remove", sessionId: ID, mode: "relocate" }, s(), TODAY)).toBe(true);
    expect(needsRegenerate({ kind: "remove", sessionId: ID, mode: "fewer" }, s(), TODAY)).toBe(false);
  });

  it("editar o agregar de hoy en adelante no mueve las demás sesiones", () => {
    expect(needsRegenerate({ kind: "update", sessionId: ID, changes: { durationMin: 30 } }, s(), TODAY)).toBe(false);
    expect(needsRegenerate({ kind: "update", sessionId: ID, changes: { durationMin: 30 } }, s({ date: TODAY }), TODAY)).toBe(false);
    expect(needsRegenerate({ kind: "add", session: { date: TODAY, sportId: "swimming", durationMin: 30, intensity: "easy" } }, undefined, TODAY)).toBe(false);
  });
});

describe("parseEditRequest — agregar una ya hecha", () => {
  const session = { date: "2026-12-10", sportId: "tennis", durationMin: 60, intensity: "moderate" };
  it("solo acepta done: true", () => {
    expect(parseEditRequest({ kind: "add", session, done: true })).toEqual({ ok: true, value: { kind: "add", session, done: true } });
    for (const done of [false, "true", 1, null]) expect(parseEditRequest({ kind: "add", session, done }).ok).toBe(false);
  });
});
