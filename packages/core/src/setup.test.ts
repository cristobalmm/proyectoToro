import { describe, expect, it } from "vitest";
import { SETUP_LIMITS, fromAvailabilitySlots, toAvailabilitySlots, validateSetup, type SetupInput } from "./setup";

const valid = (): SetupInput => ({
  targetDaysPerWeek: 3,
  focusSportId: "swimming",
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

/** Los 7 días disponibles en la mañana. */
const allWeek = (): SetupInput["availability"] =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, parts: ["morning"] }));

const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe("SETUP_LIMITS", () => {
  it("expone los límites de frecuencia (1–7), el rango ACSM (3–5) y los de duración", () => {
    expect(SETUP_LIMITS).toMatchObject({
      targetDaysMin: 1,
      targetDaysMax: 7,
      acsmDaysMin: 3,
      acsmDaysMax: 5,
      durationMin: 10,
      durationMax: 240,
    });
  });

  it("ya no tiene límites de meta en minutos", () => {
    expect(SETUP_LIMITS).not.toHaveProperty("goalMin");
    expect(SETUP_LIMITS).not.toHaveProperty("goalMax");
    expect(SETUP_LIMITS).not.toHaveProperty("whoWeeklyMinutes");
  });
});

describe("validateSetup", () => {
  it("acepta una configuración razonable sin errores ni advertencias", () => {
    const r = validateSetup(valid());
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("exige al menos un deporte", () => {
    const r = validateSetup({ ...valid(), sports: [], focusSportId: null });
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

  it("exige al menos un día con horario disponible", () => {
    const r = validateSetup({ ...valid(), availability: [{ weekday: 1, parts: [] }] });
    expect(codes(r.errors)).toContain("no_availability");
  });

  it("rechaza días de la semana inválidos", () => {
    const r = validateSetup({ ...valid(), availability: [{ weekday: 7, parts: ["morning"] }] });
    expect(codes(r.errors)).toContain("invalid_weekday");
  });
});

describe("validateSetup — frecuencia (días por semana)", () => {
  it("acepta cualquier entero de 1 a 7 sin errores", () => {
    for (const target of [1, 2, 3, 4, 5, 6, 7]) {
      const r = validateSetup({ ...valid(), availability: allWeek(), targetDaysPerWeek: target });
      expect(r.errors).toEqual([]);
      expect(r.ok).toBe(true);
    }
  });

  it("rechaza frecuencias fuera de 1–7, no enteras o NaN", () => {
    for (const target of [0, 8, 2.5, -1, Number.NaN, Infinity]) {
      const r = validateSetup({ ...valid(), targetDaysPerWeek: target });
      expect(r.ok).toBe(false);
      const e = r.errors.find((i) => i.code === "target_days_out_of_range");
      expect(e).toBeDefined();
      expect(e?.field).toBe("frequency");
      expect(e?.params).toEqual({ min: 1, max: 7 });
    }
  });

  it("no da advertencias de frecuencia si la frecuencia es inválida", () => {
    // 0 estaría bajo ACSM; 8 superaría los días disponibles y no dejaría descanso.
    for (const target of [0, 8, Number.NaN]) {
      expect(validateSetup({ ...valid(), targetDaysPerWeek: target }).warnings).toEqual([]);
    }
  });

  it("advierte (sin bloquear) si la frecuencia supera los días disponibles", () => {
    const r = validateSetup({ ...valid(), targetDaysPerWeek: 4 });
    expect(r.ok).toBe(true);
    const w = r.warnings.find((i) => i.code === "target_days_exceed_availability");
    expect(w?.field).toBe("frequency");
    expect(w?.params).toEqual({ days: 3, target: 4 });
  });

  it("no advierte si la frecuencia es exactamente igual a los días disponibles", () => {
    const r = validateSetup({ ...valid(), targetDaysPerWeek: 3 });
    expect(codes(r.warnings)).not.toContain("target_days_exceed_availability");
  });

  it("cuenta solo días distintos, válidos y con alguna franja como disponibles", () => {
    const r = validateSetup({
      ...valid(),
      targetDaysPerWeek: 3,
      availability: [
        { weekday: 0, parts: ["morning", "evening"] },
        { weekday: 1, parts: [] },
        { weekday: 4, parts: ["afternoon"] },
      ],
    });
    const w = r.warnings.find((i) => i.code === "target_days_exceed_availability");
    expect(w?.params).toEqual({ days: 2, target: 3 });
  });

  it("no advierte que la frecuencia supera la disponibilidad si no hay días disponibles (eso ya es error)", () => {
    const r = validateSetup({ ...valid(), availability: [] });
    expect(codes(r.errors)).toContain("no_availability");
    expect(codes(r.warnings)).not.toContain("target_days_exceed_availability");
  });

  it("advierte que no queda día de descanso si se piden 7 días", () => {
    const r = validateSetup({ ...valid(), availability: allWeek(), targetDaysPerWeek: 7 });
    expect(r.ok).toBe(true);
    const w = r.warnings.find((i) => i.code === "no_rest_day");
    expect(w?.field).toBe("frequency");
    expect(codes(r.warnings)).not.toContain("target_days_exceed_availability");
  });

  it("no advierte falta de descanso con 6 días o menos", () => {
    const r = validateSetup({ ...valid(), availability: allWeek(), targetDaysPerWeek: 6 });
    expect(codes(r.warnings)).not.toContain("no_rest_day");
  });

  it("con 7 días pedidos y menos disponibilidad, advierte ambas cosas", () => {
    const r = validateSetup({ ...valid(), targetDaysPerWeek: 7 });
    expect(r.ok).toBe(true);
    expect(codes(r.warnings)).toEqual(expect.arrayContaining(["no_rest_day", "target_days_exceed_availability"]));
  });

  it("advierte con honestidad (sin bloquear) si la frecuencia está bajo la recomendación ACSM de 3 a 5 días", () => {
    for (const target of [1, 2]) {
      const r = validateSetup({ ...valid(), targetDaysPerWeek: target });
      expect(r.ok).toBe(true);
      const w = r.warnings.find((i) => i.code === "target_below_acsm");
      expect(w?.field).toBe("frequency");
      expect(w?.params).toEqual({ min: 3, max: 5 });
    }
  });

  it("no advierte bajo ACSM desde 3 días en adelante", () => {
    for (const target of [3, 4, 5, 6, 7]) {
      const r = validateSetup({ ...valid(), availability: allWeek(), targetDaysPerWeek: target });
      expect(codes(r.warnings)).not.toContain("target_below_acsm");
    }
  });

  it("sobre 5 días no hay advertencia ACSM (el máximo de la recomendación no se trata como tope)", () => {
    const r = validateSetup({ ...valid(), availability: allWeek(), targetDaysPerWeek: 6 });
    expect(r.warnings).toEqual([]);
  });
});

describe("validateSetup — deporte foco", () => {
  it("acepta no tener deporte foco (null)", () => {
    const r = validateSetup({ ...valid(), focusSportId: null });
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
  });

  it("acepta como foco cualquiera de los deportes elegidos", () => {
    expect(validateSetup({ ...valid(), focusSportId: "tennis" }).errors).toEqual([]);
  });

  it("rechaza un deporte foco que no está entre los deportes elegidos", () => {
    const r = validateSetup({ ...valid(), focusSportId: "running" });
    expect(r.ok).toBe(false);
    const e = r.errors.find((i) => i.code === "focus_not_in_sports");
    expect(e?.field).toBe("focus");
    expect(e?.params).toEqual({ sportId: "running" });
  });

  it("un foco inválido no afecta las advertencias de frecuencia", () => {
    const r = validateSetup({ ...valid(), focusSportId: "running", targetDaysPerWeek: 2 });
    expect(codes(r.errors)).toContain("focus_not_in_sports");
    expect(codes(r.warnings)).toContain("target_below_acsm");
  });
});

describe("validateSetup — bordes y casos extremos", () => {
  it("acepta exactamente los límites de duración (10 y 240)", () => {
    const base = valid();
    base.sports = [
      { sportId: "swimming", typicalDurationMin: 10 },
      { sportId: "tennis", typicalDurationMin: 240 },
    ];
    expect(validateSetup(base).errors).toEqual([]);
  });

  it("rechaza duración 241 y decimal", () => {
    const a = valid();
    a.sports[0]!.typicalDurationMin = 241;
    expect(codes(validateSetup(a).errors)).toContain("duration_out_of_range");
    const b = valid();
    b.sports[0]!.typicalDurationMin = 45.5;
    expect(codes(validateSetup(b).errors)).toContain("duration_out_of_range");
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

  it("ya no emite los códigos de la meta en minutos", () => {
    const r = validateSetup({ ...valid(), targetDaysPerWeek: 1, availability: [{ weekday: 3, parts: ["evening"] }] });
    const all = [...codes(r.errors), ...codes(r.warnings)];
    expect(all).not.toContain("goal_out_of_range");
    expect(all).not.toContain("goal_below_who");
    expect(all).not.toContain("goal_exceeds_capacity");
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
