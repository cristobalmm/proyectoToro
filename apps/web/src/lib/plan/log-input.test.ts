import { describe, expect, it } from "vitest";
import { formatPace, loggedSummary, parseLogInput, swimPreview } from "./log-input";

describe("parseLogInput", () => {
  it("natación con distancia: no exige intensidad y no la guarda", () => {
    expect(parseLogInput({ sportId: "swimming", duration: "40", distance: "1500", intensity: "hard" })).toEqual({
      ok: true,
      value: { sportId: "swimming", durationMin: 40, distanceM: 1500, intensity: null },
    });
  });

  it("natación sin distancia: exige intensidad", () => {
    const r = parseLogInput({ sportId: "swimming", duration: "40", distance: "", intensity: null });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(["intensity"]);
    expect(parseLogInput({ sportId: "swimming", duration: "40", distance: " ", intensity: "easy" })).toMatchObject({ ok: true, value: { distanceM: null, intensity: "easy" } });
  });

  it("tenis: exige intensidad e ignora cualquier distancia", () => {
    expect(parseLogInput({ sportId: "tennis", duration: "60", distance: "3000", intensity: "moderate" })).toMatchObject({
      ok: true, value: { distanceM: null, intensity: "moderate" },
    });
    expect(parseLogInput({ sportId: "tennis", duration: "60", distance: "", intensity: "brutal" }).ok).toBe(false);
  });

  it("rechaza duraciones y distancias imposibles con mensajes por campo", () => {
    const r = parseLogInput({ sportId: "swimming", duration: "0", distance: "abc", intensity: null });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["distance", "duration"]);
    const fast = parseLogInput({ sportId: "swimming", duration: "5", distance: "10000", intensity: null });
    expect(!fast.ok && fast.errors.distance).toContain("récord mundial");
    expect(parseLogInput({ sportId: "tennis", duration: "601", distance: "", intensity: "easy" }).ok).toBe(false);
    expect(parseLogInput({ sportId: "tennis", duration: "45.5", distance: "", intensity: "easy" }).ok).toBe(false);
  });
});

describe("formato", () => {
  it("ritmo y resumen", () => {
    expect(formatPace(160)).toBe("2:40");
    expect(formatPace(59.6)).toBe("1:00");
    expect(loggedSummary({ durationMin: 40, distanceM: 1500 })).toBe("40 min · 1.500 m · 2:40/100 m");
    expect(loggedSummary({ durationMin: 60, intensity: "hard" })).toBe("60 min · intensidad 3");
    expect(loggedSummary({ durationMin: 45 })).toBe("45 min");
  });

  it("vista previa de natación", () => {
    expect(swimPreview(40, 1500)).toEqual({ pace: "2:40", band: "ritmo tranquilo" });
    expect(swimPreview(40, 2000)).toEqual({ pace: "2:00", band: "ritmo medio" });
    expect(swimPreview(5, 10000)).toBeNull();
  });
});
