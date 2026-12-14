import { describe, expect, it } from "vitest";
import { busyText, coachFailure } from "./failure";

const base = { ok: false as const, requests: 1, toolsCalled: [], inputTokens: 0, outputTokens: 0 };

describe("coachFailure", () => {
  it("tope por minuto: busy con los segundos redondeados hacia arriba; sin gasto, no cuenta para el tope diario", () => {
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "minute", retryAfterS: 0.4 } })).toEqual({
      body: { error: "busy", retryAfterS: 1 },
      status: 429,
      release: true,
    });
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "minute" } }).body).toEqual({ error: "busy" });
  });
  it("si ya se gastaron tokens (falló a mitad), sí cuenta", () => {
    expect(coachFailure({ ...base, inputTokens: 2400, reason: "rate_limited", rateLimit: { kind: "minute", retryAfterS: 9 } }).release).toBe(false);
  });
  it("desconocido: busy solo con una espera corta (120 s o menos)", () => {
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "unknown", retryAfterS: 120 } }).body.error).toBe("busy");
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "unknown", retryAfterS: 121 } }).body.error).toBe("unavailable");
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "unknown" } }).body.error).toBe("unavailable");
    expect(coachFailure({ ...base, reason: "rate_limited" }).body.error).toBe("unavailable");
  });
  it("saturado: busy sin segundos; cupo diario o petición demasiado grande: no disponible", () => {
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "overloaded" } }).body).toEqual({ error: "busy" });
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "day", retryAfterS: 30 } }).body.error).toBe("unavailable");
    expect(coachFailure({ ...base, reason: "rate_limited", rateLimit: { kind: "too_large" } })).toEqual({ body: { error: "too_big" }, status: 413, release: true });
  });
  it("respuesta cortada y otras fallas", () => {
    expect(coachFailure({ ...base, reason: "too_long" })).toEqual({ body: { error: "too_long" }, status: 503, release: false });
    expect(coachFailure({ ...base, reason: "unavailable" })).toEqual({ body: { error: "unavailable" }, status: 503, release: false });
  });
});

describe("busyText", () => {
  it("con y sin segundos", () => {
    expect(busyText(12)).toContain("en 12 s");
    expect(busyText()).toContain("en un rato");
    expect(busyText()).toContain("tu mensaje quedó arriba");
  });
});
