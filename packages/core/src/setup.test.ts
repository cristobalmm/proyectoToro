import { describe, expect, it } from "vitest";
import { fromAvailabilitySlots, toAvailabilitySlots, validateSetup, type SetupInput } from "./setup";

const valid = (): SetupInput => ({
  weeklyMinutesGoal: 150,
  sports: [
    { sportId: "swimming", typicalDurationMin: 45 },
    { sportId: "tennis", typicalDurationMin: 60 },
  ],
  availability: [
    { weekday: 0, parts: ["morning"] },
    { weekday: 2, parts: ["evening"] },
    { weekday: 5, parts: ["morning", "afternoon"] },
  ],
});

const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe("validateSetup", () => {
  it("acepta una configuración razonable sin errores ni advertencias", () => {
    const r = validateSetup(valid());
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("exige al menos un deporte", () => {
    const r = validateSetup({ ...valid(), sports: [] });
    expect(r.ok).toBe(false);
    expect(codes(r.errors)).toContain("no_sports");
  });

  it("rechaza deportes repetidos", () => {
    const input = valid();
    input.sports.push({ sportId: "swimming", typicalDurationMin: 30 });
    expect(codes(validateSetup(input).errors)).toContain("duplicate_sport");
  });

  it("rechaza duraciones fuera de 10–240 minutos", () => {
    const input = valid();
    input.sports[0]!.typicalDurationMin = 5;
    expect(codes(validateSetup(input).errors)).toContain("duration_out_of_range");
  });

  it("rechaza metas fuera de 30–600 minutos o no enteras", () => {
    expect(codes(validateSetup({ ...valid(), weeklyMinutesGoal: 20 }).errors)).toContain("goal_out_of_range");
    expect(codes(validateSetup({ ...valid(), weeklyMinutesGoal: 700 }).errors)).toContain("goal_out_of_range");
    expect(codes(validateSetup({ ...valid(), weeklyMinutesGoal: 150.5 }).errors)).toContain("goal_out_of_range");
  });

  it("exige al menos un día con horario disponible", () => {
    const r = validateSetup({ ...valid(), availability: [{ weekday: 1, parts: [] }] });
    expect(codes(r.errors)).toContain("no_availability");
  });

  it("rechaza días de la semana inválidos", () => {
    const r = validateSetup({ ...valid(), availability: [{ weekday: 7, parts: ["morning"] }] });
    expect(codes(r.errors)).toContain("invalid_weekday");
  });

  it("advierte (sin bloquear) si la meta está bajo la recomendación OMS de 150 min", () => {
    const r = validateSetup({ ...valid(), weeklyMinutesGoal: 90 });
    expect(r.ok).toBe(true);
    expect(codes(r.warnings)).toContain("goal_below_who");
  });

  it("advierte con honestidad si la meta no cabe en los días disponibles", () => {
    // 1 día disponible × sesión más larga de 60 min = 60 min posibles < 150
    const r = validateSetup({ ...valid(), availability: [{ weekday: 3, parts: ["evening"] }] });
    expect(r.ok).toBe(true);
    const w = r.warnings.find((i) => i.code === "goal_exceeds_capacity");
    expect(w?.params).toEqual({ capacity: 60, goal: 150, days: 1 });
  });
});

describe("toAvailabilitySlots", () => {
  it("convierte franjas en horarios concretos, ordenados por día", () => {
    const slots = toAvailabilitySlots([
      { weekday: 5, parts: ["evening"] },
      { weekday: 0, parts: ["afternoon", "morning"] },
    ]);
    expect(slots).toEqual([
      { weekday: 0, startTime: "07:00", endTime: "12:00" },
      { weekday: 0, startTime: "12:00", endTime: "18:00" },
      { weekday: 5, startTime: "18:00", endTime: "22:00" },
    ]);
  });
});

describe("validateSetup — bordes y casos extremos", () => {
  it("acepta exactamente los límites (duración 10 y 240, meta 30 y 600)", () => {
    const base = valid();
    base.sports = [
      { sportId: "swimming", typicalDurationMin: 10 },
      { sportId: "tennis", typicalDurationMin: 240 },
    ];
    expect(validateSetup({ ...base, weeklyMinutesGoal: 30 }).errors).toEqual([]);
    expect(validateSetup({ ...base, weeklyMinutesGoal: 600 }).errors).toEqual([]);
  });

  it("rechaza duración 241, decimal y metas NaN o infinitas", () => {
    const a = valid();
    a.sports[0]!.typicalDurationMin = 241;
    expect(codes(validateSetup(a).errors)).toContain("duration_out_of_range");
    const b = valid();
    b.sports[0]!.typicalDurationMin = 45.5;
    expect(codes(validateSetup(b).errors)).toContain("duration_out_of_range");
    expect(codes(validateSetup({ ...valid(), weeklyMinutesGoal: Number.NaN }).errors)).toContain("goal_out_of_range");
    expect(codes(validateSetup({ ...valid(), weeklyMinutesGoal: Infinity }).errors)).toContain("goal_out_of_range");
  });

  it("no da advertencias si la meta es inválida", () => {
    expect(validateSetup({ ...valid(), weeklyMinutesGoal: 5 }).warnings).toEqual([]);
  });

  it("rechaza días repetidos y no cuenta días inválidos como disponibles", () => {
    const dup = validateSetup({ ...valid(), availability: [{ weekday: 1, parts: ["morning"] }, { weekday: 1, parts: ["evening"] }] });
    expect(codes(dup.errors)).toContain("duplicate_weekday");
    const invalidOnly = validateSetup({ ...valid(), availability: [{ weekday: 9, parts: ["morning"] }] });
    expect(codes(invalidOnly.errors)).toEqual(expect.arrayContaining(["invalid_weekday", "no_availability"]));
  });

  it("rechaza deportes que no están en el catálogo, si se entrega el catálogo", () => {
    const input = valid();
    input.sports.push({ sportId: "futbol", typicalDurationMin: 60 });
    expect(codes(validateSetup(input, { knownSports: ["swimming", "tennis"] }).errors)).toContain("unknown_sport");
    expect(codes(validateSetup(valid(), { knownSports: ["swimming", "tennis"] }).errors)).toEqual([]);
  });
});

describe("toAvailabilitySlots / fromAvailabilitySlots", () => {
  it("con lista vacía devuelve vacío y no duplica franjas repetidas", () => {
    expect(toAvailabilitySlots([])).toEqual([]);
    expect(toAvailabilitySlots([{ weekday: 2, parts: ["morning", "morning"] }])).toHaveLength(1);
  });

  it("ida y vuelta: franjas → horarios de la base (HH:MM:SS) → franjas", () => {
    const original = [
      { weekday: 0, parts: ["morning", "evening"] as const },
      { weekday: 4, parts: ["afternoon"] as const },
    ].map((d) => ({ ...d, parts: [...d.parts] }));
    const fromDb = toAvailabilitySlots(original).map((s) => ({ weekday: s.weekday, startTime: `${s.startTime}:00` }));
    expect(fromAvailabilitySlots(fromDb)).toEqual(original);
  });

  it("ignora horarios que no corresponden a una franja conocida", () => {
    expect(fromAvailabilitySlots([{ weekday: 1, startTime: "09:30:00" }])).toEqual([]);
  });
});
