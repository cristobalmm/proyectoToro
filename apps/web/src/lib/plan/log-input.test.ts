import { describe, expect, it } from "vitest";
import { distanceField, formatPace, loggedSummary, parseLogInput, swimPreview } from "./log-input";

describe("parseLogInput", () => {
  it("natación con distancia: no exige intensidad y no la guarda", () => {
    expect(parseLogInput({ sportId: "swimming", duration: "40", distance: "1500", intensity: "hard" })).toEqual({
      ok: true,
      value: { sportId: "swimming", durationMin: 40, distanceM: 1500, elevationM: null, routeName: null, intensity: null },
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
    expect(loggedSummary({ durationMin: 60, intensity: "hard" })).toBe("60 min · intensidad exigente");
    expect(loggedSummary({ durationMin: 45 })).toBe("45 min");
  });

  it("vista previa de natación", () => {
    expect(swimPreview(40, 1500)).toEqual({ pace: "2:40", band: "ritmo tranquilo" });
    expect(swimPreview(40, 2000)).toEqual({ pace: "2:00", band: "ritmo medio" });
    expect(swimPreview(5, 10000)).toBeNull();
  });
});

describe("parseLogInput — trote y trekking (ADR 0019)", () => {
  it("trote: distancia en km (con coma o punto), guardada en metros, e intensidad", () => {
    expect(parseLogInput({ sportId: "running", duration: "30", distance: "5,2", intensity: "moderate" })).toEqual({
      ok: true,
      value: { sportId: "running", durationMin: 30, distanceM: 5200, elevationM: null, routeName: null, intensity: "moderate" },
    });
    expect(parseLogInput({ sportId: "running", duration: "30", distance: "5.2", intensity: "moderate" })).toMatchObject({ ok: true, value: { distanceM: 5200 } });
  });

  it("trote: la distancia es opcional", () => {
    expect(parseLogInput({ sportId: "running", duration: "30", distance: "", intensity: "easy" })).toMatchObject({ ok: true, value: { distanceM: null } });
  });

  it("trote: más de 25 km/h no calza con el tiempo", () => {
    const r = parseLogInput({ sportId: "running", duration: "30", distance: "15", intensity: "hard" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.distance).toMatch(/25 km\/h/);
  });

  it("trekking: distancia y desnivel opcionales; el desnivel no puede superar la distancia", () => {
    expect(parseLogInput({ sportId: "hiking", duration: "180", distance: "10", elevation: "500", intensity: "moderate" })).toEqual({
      ok: true,
      value: { sportId: "hiking", durationMin: 180, distanceM: 10000, elevationM: 500, routeName: null, intensity: "moderate" },
    });
    expect(parseLogInput({ sportId: "hiking", duration: "180", distance: "", elevation: "", intensity: "moderate" })).toMatchObject({
      ok: true,
      value: { distanceM: null, elevationM: null },
    });
    const r = parseLogInput({ sportId: "hiking", duration: "180", distance: "1", elevation: "2000", intensity: "moderate" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(["elevation"]);
    expect(parseLogInput({ sportId: "hiking", duration: "180", distance: "", elevation: "-5", intensity: "easy" }).ok).toBe(false);
    expect(parseLogInput({ sportId: "hiking", duration: "180", distance: "", elevation: "12,5", intensity: "easy" }).ok).toBe(false);
  });

  it("el desnivel se ignora fuera del trekking", () => {
    expect(parseLogInput({ sportId: "running", duration: "30", distance: "", elevation: "300", intensity: "easy" })).toMatchObject({ ok: true, value: { elevationM: null } });
  });

  it("fútbol y gimnasio: solo tiempo e intensidad", () => {
    expect(parseLogInput({ sportId: "football", duration: "90", distance: "8", intensity: "hard" })).toMatchObject({ ok: true, value: { distanceM: null, intensity: "hard" } });
    expect(parseLogInput({ sportId: "gym", duration: "60", distance: "", intensity: null }).ok).toBe(false);
  });
});

describe("distanceField", () => {
  it("qué campo de distancia muestra cada deporte", () => {
    expect(distanceField("swimming")).toEqual({ unit: "m", label: "Distancia (metros)", recommended: false });
    expect(distanceField("running")).toEqual({ unit: "km", label: "Distancia (km)", recommended: true });
    expect(distanceField("hiking")).toEqual({ unit: "km", label: "Distancia (km)", recommended: true });
    expect(distanceField("tennis")).toBeNull();
    expect(distanceField("gym")).toBeNull();
  });
});

describe("loggedSummary — km y desnivel", () => {
  it("trote y trekking en km, con ritmo o desnivel", () => {
    expect(loggedSummary({ sportId: "running", durationMin: 30, distanceM: 5000 })).toBe("30 min · 5 km · 6:00/km");
    expect(loggedSummary({ sportId: "hiking", durationMin: 180, distanceM: 10500, elevationM: 600 })).toBe("180 min · 10,5 km · 600 m de desnivel");
  });
});

describe("parseLogInput — nombre del trekking (ADR 0020)", () => {
  const hike = (route: unknown) => parseLogInput({ sportId: "hiking", duration: "150", distance: "", route, intensity: "moderate" });

  it("se guarda limpio", () => {
    const r = hike("  Cerro   Manquehue ");
    expect(r.ok && r.value.routeName).toBe("Cerro Manquehue");
  });
  it("vacío o ausente = sin nombre", () => {
    for (const v of ["", "   ", null, undefined]) {
      const r = hike(v);
      expect(r.ok && r.value.routeName).toBeNull();
    }
  });
  it("más de 60 caracteres es error", () => {
    const r = hike("a".repeat(61));
    expect(!r.ok && r.errors.route).toBe("El nombre puede tener hasta 60 caracteres.");
  });
  it("en otros deportes se ignora", () => {
    const r = parseLogInput({ sportId: "running", duration: "30", distance: "", route: "Parque", intensity: "moderate" });
    expect(r.ok && r.value.routeName).toBeNull();
  });
});

describe("formatPace", () => {
  it("m:ss y, desde una hora, h:mm:ss", () => {
    expect(formatPace(95)).toBe("1:35");
    expect(formatPace(720)).toBe("12:00");
    expect(formatPace(3599)).toBe("59:59");
    expect(formatPace(3600)).toBe("1:00:00");
    expect(formatPace(36000)).toBe("10:00:00");
  });
});

describe("doneSportOf (fútbol con plan B, ADR 0021)", () => {
  it("sin elegir, o eligiendo el de la sesión: el de la sesión", async () => {
    const { doneSportOf } = await import("./log-input");
    expect(doneSportOf("football", "running", null)).toBe("football");
    expect(doneSportOf("football", "running", "")).toBe("football");
    expect(doneSportOf("football", "running", "football")).toBe("football");
  });
  it("el plan B solo si la sesión lo tiene; cualquier otro, null", async () => {
    const { doneSportOf } = await import("./log-input");
    expect(doneSportOf("football", "running", "running")).toBe("running");
    expect(doneSportOf("football", "running", "swimming")).toBeNull();
    expect(doneSportOf("tennis", null, "running")).toBeNull();
  });
});
