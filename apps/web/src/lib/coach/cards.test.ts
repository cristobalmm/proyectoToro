import { describe, expect, it } from "vitest";
import { isCard, restoreCard, toModelTurn, type Card } from "./cards";
import type { CoachProposal } from "./proposals";

const p: CoachProposal = { kind: "day_context", date: "2026-12-15", choice: "rest", facilities: [], includePrevDay: false, title: "Mañana: No puedo entrenar", detail: "" };

describe("toModelTurn", () => {
  it("sin tarjetas: solo rol y texto (no se cuela el estado local)", () => {
    expect(toModelTurn({ role: "user", content: "hola" })).toEqual({ role: "user", content: "hola" });
  });
  it("le cuenta al modelo qué pasó con cada tarjeta", () => {
    const cards: Card[] = [
      { p, state: "applied" },
      { p, state: "discarded" },
      { p, state: "open", error: "x" },
    ];
    expect(toModelTurn({ role: "assistant", content: "Te propongo esto.", cards })).toEqual({
      role: "assistant",
      content:
        "[La persona aplicó: Mañana: No puedo entrenar]\n[La persona descartó: Mañana: No puedo entrenar]\n[Propuesta sin aplicar: Mañana: No puedo entrenar]\nTe propongo esto.",
    });
  });
});

describe("isCard", () => {
  it("solo acepta tarjetas conocidas al leer lo guardado", () => {
    expect(isCard({ p, state: "open" })).toBe(true);
    expect(isCard({ p: { ...p, kind: "other" }, state: "open" })).toBe(false);
    expect(isCard(null)).toBe(false);
    expect(isCard({ state: "open" })).toBe(false);
    expect(isCard({ p, state: "raro" })).toBe(false);
    expect(isCard({ p: { ...p, facilities: "pool" }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...p, facilities: ["beach"] }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...p, date: "mañana" }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...p, choice: "nada" }, state: "open" })).toBe(false);
  });
  it("tarjetas de registro: sesión con id válido y campos de texto", () => {
    const log = {
      kind: "log_session",
      date: "2026-12-16",
      sessionId: "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a6b",
      sportId: "swimming",
      form: { duration: "40", distance: "1500", elevation: "", route: "", intensity: "" },
      title: "t",
      detail: "d",
    };
    expect(isCard({ p: log, state: "open" })).toBe(true);
    expect(isCard({ p: { ...log, sessionId: "s3" }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...log, form: { ...log.form, duration: 40 } }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...log, form: null }, state: "open" })).toBe(false);
  });
  it("tarjetas de cambio al plan: plan con id válido y pedido que pasa el validador de Editar", () => {
    const plan = {
      kind: "plan_change",
      date: "2026-12-18",
      planId: "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a60",
      req: { kind: "update", sessionId: "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a61", changes: { date: "2026-12-19" } },
      title: "t",
      detail: "d",
    };
    expect(isCard({ p: plan, state: "open" })).toBe(true);
    expect(isCard({ p: { ...plan, planId: "x" }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...plan, req: { kind: "update", sessionId: "x", changes: {} } }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...plan, req: { kind: "drop" } }, state: "open" })).toBe(false);
  });
  it("una tarjeta que quedó aplicando se reabre; las demás conservan su estado (sin el error viejo)", () => {
    expect(restoreCard({ p, state: "applying" })).toEqual({ p, state: "open" });
    expect(restoreCard({ p, state: "applied" })).toEqual({ p, state: "applied" });
    expect(restoreCard({ p, state: "open", error: "x" })).toEqual({ p, state: "open" });
    // Un registro parcial sigue avisando después de recargar.
    expect(restoreCard({ p, state: "applied", note: "Falta el detalle." })).toEqual({ p, state: "applied", note: "Falta el detalle." });
  });
  it("las notas sobreviven al recorte del servidor de un turno largo", () => {
    const t = toModelTurn({ role: "assistant", content: "x".repeat(5000), cards: [{ p, state: "applied" }] });
    expect(t.content.slice(0, 2000)).toContain("[La persona aplicó:");
  });
});

describe("isCard — registro fuera del plan", () => {
  it("plan con id válido, pedido de agregar y campos de texto", () => {
    const extra = {
      kind: "log_extra",
      date: "2026-12-16",
      planId: "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a60",
      req: { kind: "add", session: { date: "2026-12-16", sportId: "tennis", durationMin: 100, intensity: "hard" }, done: true },
      form: { duration: "100", distance: "", elevation: "", route: "", intensity: "hard" },
      title: "t",
      detail: "d",
    };
    expect(isCard({ p: extra, state: "open" })).toBe(true);
    expect(isCard({ p: { ...extra, planId: "x" }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...extra, form: null }, state: "open" })).toBe(false);
    expect(isCard({ p: { ...extra, req: { kind: "remove", sessionId: extra.planId, mode: "fewer" } }, state: "open" })).toBe(false);
  });
});
