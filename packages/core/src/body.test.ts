import { describe, expect, it } from "vitest";
import {
  HEIGHT_MAX_CM,
  HEIGHT_MIN_CM,
  MAX_WEIGHT_BACKDATE_DAYS,
  WEIGH_INTERVAL_DAYS,
  WEIGH_SNOOZE_DAYS,
  WEIGHT_MAX_KG,
  WEIGHT_MIN_KG,
  latestWeight,
  parseHeight,
  parseTargetDays,
  parseWeight,
  snoozeUntil,
  validateMeasuredOn,
  weighReminder,
} from "./body";
import { addDays } from "./dates";
import type { ISODate } from "./types";

// "Hoy" de referencia: lunes 2026-12-07.
const TODAY: ISODate = "2026-12-07";

/** Verifica que el resultado sea un error del campo indicado, con mensaje no vacío. */
function expectIssue(result: { ok: boolean; issue?: { field: string; message: string } }, field: string) {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.issue?.field).toBe(field);
  expect(result.issue?.message.trim().length).toBeGreaterThan(0);
}

describe("constantes del módulo corporal", () => {
  it("reflejan los CHECK de la migración 0013 y los intervalos acordados", () => {
    expect(HEIGHT_MIN_CM).toBe(100);
    expect(HEIGHT_MAX_CM).toBe(250);
    expect(WEIGHT_MIN_KG).toBe(25);
    expect(WEIGHT_MAX_KG).toBe(300);
    expect(WEIGH_INTERVAL_DAYS).toBe(28);
    expect(MAX_WEIGHT_BACKDATE_DAYS).toBe(365);
    expect(WEIGH_SNOOZE_DAYS).toBe(7);
  });
});

describe("parseHeight", () => {
  it("acepta un entero en cm como string, con espacios alrededor", () => {
    expect(parseHeight("175")).toEqual({ ok: true, value: 175 });
    expect(parseHeight("  180 ")).toEqual({ ok: true, value: 180 });
  });

  it("acepta un entero en cm como número", () => {
    expect(parseHeight(165)).toEqual({ ok: true, value: 165 });
  });

  it("vacío, espacios, null o undefined significan 'sin estatura' (es opcional)", () => {
    for (const raw of ["", "   ", null, undefined]) {
      expect(parseHeight(raw)).toEqual({ ok: true, value: null });
    }
  });

  it("acepta los límites 100 y 250 inclusive", () => {
    expect(parseHeight("100")).toEqual({ ok: true, value: 100 });
    expect(parseHeight(250)).toEqual({ ok: true, value: 250 });
  });

  it("rechaza valores fuera de rango (99 y 251)", () => {
    expectIssue(parseHeight("99"), "height");
    expectIssue(parseHeight(251), "height");
  });

  it("rechaza decimales, metros con coma y texto no numérico", () => {
    for (const raw of ["175.5", 175.5, "1,75", "1.75", "abc", "175cm"]) {
      expectIssue(parseHeight(raw), "height");
    }
  });
});

describe("parseWeight", () => {
  it("acepta decimal con punto o con coma", () => {
    expect(parseWeight("72.5")).toEqual({ ok: true, value: 72.5 });
    expect(parseWeight("72,5")).toEqual({ ok: true, value: 72.5 });
    expect(parseWeight(" 80 ")).toEqual({ ok: true, value: 80 });
    expect(parseWeight(68)).toEqual({ ok: true, value: 68 });
  });

  it("redondea a un decimal", () => {
    expect(parseWeight("72.46")).toEqual({ ok: true, value: 72.5 });
    expect(parseWeight("72,44")).toEqual({ ok: true, value: 72.4 });
  });

  it("el peso es obligatorio: vacío, null o undefined es un error", () => {
    for (const raw of ["", "   ", null, undefined]) {
      expectIssue(parseWeight(raw), "weight");
    }
  });

  it("acepta los límites 25 y 300 inclusive", () => {
    expect(parseWeight("25")).toEqual({ ok: true, value: 25 });
    expect(parseWeight("300")).toEqual({ ok: true, value: 300 });
  });

  it("aplica el rango después de redondear", () => {
    // 24.96 → 25.0 (válido); 300.04 → 300.0 (válido)
    expect(parseWeight("24.96")).toEqual({ ok: true, value: 25 });
    expect(parseWeight("300.04")).toEqual({ ok: true, value: 300 });
    // 24.94 → 24.9 (inválido); 300.05 → 300.1 (inválido)
    expectIssue(parseWeight("24.94"), "weight");
    expectIssue(parseWeight("300.05"), "weight");
  });

  it("rechaza NaN, Infinity, negativos y texto con unidades", () => {
    for (const raw of [Number.NaN, Number.POSITIVE_INFINITY, "Infinity", "-70", -70, "72kg", "abc"]) {
      expectIssue(parseWeight(raw), "weight");
    }
  });
});

describe("validateMeasuredOn", () => {
  it("acepta hoy como fecha de medición", () => {
    expect(validateMeasuredOn(TODAY, TODAY)).toEqual({ ok: true, value: TODAY });
  });

  it("rechaza fechas futuras, incluso mañana", () => {
    expectIssue(validateMeasuredOn("2026-12-08", TODAY), "date");
  });

  it("acepta exactamente 365 días atrás y rechaza 366", () => {
    expect(validateMeasuredOn("2025-12-07", TODAY)).toEqual({ ok: true, value: "2025-12-07" });
    expectIssue(validateMeasuredOn("2025-12-06", TODAY), "date");
  });

  it("calcula bien los 365 días cruzando un año bisiesto", () => {
    // 2024 es bisiesto: 365 días antes de 2025-01-15 es 2024-01-16.
    const today = "2025-01-15";
    expect(addDays(today, -365)).toBe("2024-01-16");
    expect(validateMeasuredOn("2024-01-16", today)).toEqual({ ok: true, value: "2024-01-16" });
    expectIssue(validateMeasuredOn("2024-01-15", today), "date");
  });

  it("rechaza valores que no son fechas ISO válidas", () => {
    for (const raw of ["", "2026-13-01", "07-12-2026", "2026-02-30", null, undefined, 20261207]) {
      expectIssue(validateMeasuredOn(raw, TODAY), "date");
    }
  });
});

describe("parseTargetDays", () => {
  it("acepta enteros entre 1 y 7 como string o número", () => {
    expect(parseTargetDays("1")).toEqual({ ok: true, value: 1 });
    expect(parseTargetDays(7)).toEqual({ ok: true, value: 7 });
    expect(parseTargetDays(" 4 ")).toEqual({ ok: true, value: 4 });
  });

  it("rechaza 0, 8, decimales, vacío y texto", () => {
    for (const raw of ["0", "8", 0, 8, "3.5", 3.5, "", null, undefined, "tres"]) {
      expectIssue(parseTargetDays(raw), "targetDays");
    }
  });
});

describe("latestWeight", () => {
  it("devuelve null si no hay registros", () => {
    expect(latestWeight([])).toBeNull();
  });

  it("devuelve el registro con la fecha más reciente aunque la lista venga desordenada", () => {
    const weights = [
      { measuredOn: "2026-10-01", weightKg: 75 },
      { measuredOn: "2026-12-01", weightKg: 73.2 },
      { measuredOn: "2026-11-01", weightKg: 74.1 },
    ];
    expect(latestWeight(weights)).toEqual({ measuredOn: "2026-12-01", weightKg: 73.2 });
  });

  it("compara fechas correctamente al cruzar el año", () => {
    const weights = [
      { measuredOn: "2027-01-02", weightKg: 70 },
      { measuredOn: "2026-12-31", weightKg: 71 },
    ];
    expect(latestWeight(weights)).toEqual({ measuredOn: "2027-01-02", weightKg: 70 });
  });

  it("con un solo registro devuelve ese registro", () => {
    expect(latestWeight([{ measuredOn: TODAY, weightKg: 80 }])).toEqual({ measuredOn: TODAY, weightKg: 80 });
  });
});

describe("weighReminder", () => {
  const base = { enabled: true, lastMeasuredOn: null as ISODate | null, today: TODAY, snoozedUntil: null as ISODate | null };

  it("si el recordatorio está desactivado nunca está pendiente", () => {
    expect(weighReminder({ ...base, enabled: false })).toEqual({ due: false });
    expect(weighReminder({ ...base, enabled: false, lastMeasuredOn: "2025-01-01" })).toEqual({ due: false });
  });

  it("sin pesajes previos pide el primer pesaje", () => {
    expect(weighReminder(base)).toEqual({ due: true, reason: "first", daysSince: null });
  });

  it("con 27 días desde el último pesaje todavía no está pendiente", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-11-10" })).toEqual({ due: false });
  });

  it("con exactamente 28 días está pendiente por intervalo", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-11-09" })).toEqual({
      due: true,
      reason: "interval",
      daysSince: 28,
    });
  });

  it("con más de 28 días informa los días transcurridos", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-10-07" })).toEqual({
      due: true,
      reason: "interval",
      daysSince: 61,
    });
  });

  it("pesarse hoy deja el recordatorio en no pendiente", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: TODAY })).toEqual({ due: false });
  });

  it("cuenta bien los 28 días cruzando fin de año", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-12-20", today: "2027-01-17" })).toEqual({
      due: true,
      reason: "interval",
      daysSince: 28,
    });
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-12-20", today: "2027-01-16" })).toEqual({ due: false });
  });

  it("cuenta bien los 28 días en febrero bisiesto", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2028-02-01", today: "2028-02-29" })).toEqual({
      due: true,
      reason: "interval",
      daysSince: 28,
    });
  });

  it("un último pesaje en el futuro (desfase de reloj) no deja el recordatorio pendiente", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-12-10" })).toEqual({ due: false });
  });

  it("mientras está pospuesto (hoy antes de snoozedUntil) no está pendiente", () => {
    expect(weighReminder({ ...base, snoozedUntil: "2026-12-08" })).toEqual({ due: false });
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-10-01", snoozedUntil: "2026-12-14" })).toEqual({
      due: false,
    });
  });

  it("el día en que vence la posposición vuelve a estar pendiente", () => {
    expect(weighReminder({ ...base, snoozedUntil: TODAY })).toEqual({ due: true, reason: "first", daysSince: null });
  });

  it("una posposición ya vencida no aplica", () => {
    expect(weighReminder({ ...base, lastMeasuredOn: "2026-11-09", snoozedUntil: "2026-12-01" })).toEqual({
      due: true,
      reason: "interval",
      daysSince: 28,
    });
  });

  it("ignora un snoozedUntil que no es fecha ISO válida", () => {
    expect(weighReminder({ ...base, snoozedUntil: "mañana" })).toEqual({ due: true, reason: "first", daysSince: null });
  });
});

describe("snoozeUntil", () => {
  it("pospone 7 días desde hoy", () => {
    expect(snoozeUntil(TODAY)).toBe("2026-12-14");
  });

  it("cruza fin de mes y de año correctamente", () => {
    expect(snoozeUntil("2026-12-28")).toBe("2027-01-04");
    expect(snoozeUntil("2028-02-25")).toBe("2028-03-03");
  });

  it("la fecha devuelta hace que el recordatorio vuelva justo ese día", () => {
    const until = snoozeUntil(TODAY);
    expect(weighReminder({ enabled: true, lastMeasuredOn: null, today: addDays(until, -1), snoozedUntil: until })).toEqual({
      due: false,
    });
    expect(weighReminder({ enabled: true, lastMeasuredOn: null, today: until, snoozedUntil: until }).due).toBe(true);
  });
});

describe("parseHeight — números no finitos", () => {
  it("NaN e Infinity son un error, no 'sin estatura'", () => {
    expect(parseHeight(Number.NaN).ok).toBe(false);
    expect(parseHeight(Number.POSITIVE_INFINITY).ok).toBe(false);
  });
});
