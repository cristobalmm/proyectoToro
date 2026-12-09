import { describe, expect, it } from "vitest";
import { dateIn, planNoteOf } from "./dates";

describe("dateIn", () => {
  it("usa la zona horaria del usuario: a las 01:30 UTC en Chile todavía es el día anterior", () => {
    expect(dateIn("America/Santiago", "2026-12-09T01:30:00Z")).toBe("2026-12-08");
    expect(dateIn("UTC", "2026-12-09T01:30:00Z")).toBe("2026-12-09");
  });
  it("con una zona inválida usa la de Chile", () => {
    expect(dateIn("Marte/Olimpo", "2026-12-09T01:30:00Z")).toBe("2026-12-08");
  });
});

describe("planNoteOf", () => {
  it("devuelve solo la primera oración (el porqué del cambio)", () => {
    expect(planNoteOf("Reacomodé lo que queda de la semana porque faltaste a una sesión. Plan reacomodado desde hoy: 3 días.")).toBe(
      "Reacomodé lo que queda de la semana porque faltaste a una sesión.",
    );
  });
  it("sin explicación no hay nota", () => {
    expect(planNoteOf(null)).toBeNull();
    expect(planNoteOf("")).toBeNull();
  });
});

describe("planNoteOf — texto de una sola oración", () => {
  it("sin '. ' devuelve el texto completo", () => {
    expect(planNoteOf("Plan de la semana")).toBe("Plan de la semana");
  });
});
