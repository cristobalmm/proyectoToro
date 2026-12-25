import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { PROGRESSION, progressionSuggestion, type LastProgression } from "./progression";
import { RULES } from "./rules";
import type { ISODate, SessionLog } from "./types";

/**
 * Semana en curso: lunes 2026-12-07, hoy jueves 2026-12-10.
 * Semanas completas (de la más reciente hacia atrás): 11-30, 11-23, 11-16, 11-09, 11-02, 10-26.
 */
const TODAY = "2026-12-10";
const CURRENT = "2026-12-07";

const log = (date: ISODate, sportId = "swimming", durationMin = 45): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
});

/** `days` días activos (lunes, martes, …) en la semana que parte en `ws`. */
const weekLogs = (ws: ISODate, days: number, sportId = "swimming"): SessionLog[] =>
  Array.from({ length: days }, (_, i) => log(addDays(ws, i), sportId));

/** Varias semanas con la misma cantidad de días activos. */
const weeks = (starts: ISODate[], days: number, sportId = "swimming"): SessionLog[] =>
  starts.flatMap((ws) => weekLogs(ws, days, sportId));

const base = {
  today: TODAY,
  targetDays: 3,
  focusSportId: "swimming" as string | null,
  typicalBySport: { swimming: 45, tennis: 60 } as Record<string, number>,
};

describe("PROGRESSION", () => {
  it("expone los umbrales acordados en la ADR 0021 (P4b)", () => {
    expect(PROGRESSION).toEqual({
      WEEKS_TO_RAISE: 3,
      WEEKS_TO_LOWER: 2,
      MINUTES_STEP: 5,
      MAX_DAYS: 5,
      MIN_DAYS: 1,
      MIN_TYPICAL_MIN: 10,
      MAX_TYPICAL_MIN: 240,
    });
  });
});

describe("progressionSuggestion — subir", () => {
  it("sin registros no sugiere nada", () => {
    expect(progressionSuggestion({ ...base, logs: [] })).toBeNull();
  });

  it("tras 3 semanas completas cumplidas sugiere +5 min al deporte foco", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs })).toEqual({
      direction: "up",
      change: "minutes",
      sportId: "swimming",
      from: 45,
      to: 50,
      weeks: 3,
    });
  });

  it("informa en `weeks` todas las semanas seguidas cumplidas, no solo 3", () => {
    const logs = weeks(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs })?.weeks).toBe(5);
  });

  it("con solo 2 semanas cumplidas seguidas no sugiere nada", () => {
    const logs = [...weekLogs("2026-11-16", 1), ...weeks(["2026-11-23", "2026-11-30"], 3)];
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
  });

  it("una semana fallada corta la racha aunque antes hubiera semanas cumplidas", () => {
    const logs = [...weeks(["2026-11-02", "2026-11-09", "2026-11-16"], 3), ...weekLogs("2026-11-23", 2), ...weekLogs("2026-11-30", 3)];
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
  });

  it("la semana en curso no cuenta aunque ya esté cumplida", () => {
    const logs = [...weeks(["2026-11-23", "2026-11-30"], 3), ...weekLogs(CURRENT, 3)];
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
  });

  it("los registros con duración inválida no cuentan como día activo", () => {
    const logs = [
      ...weeks(["2026-11-23", "2026-11-30"], 3),
      log("2026-11-16", "swimming", 0),
      log("2026-11-17", "swimming", 0),
      log("2026-11-18", "swimming", 0),
    ];
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
  });

  it("respeta la meta propia de cada semana (weekTargets): una semana con meta menor cuenta como cumplida", () => {
    const logs = [...weekLogs("2026-11-16", 3), ...weekLogs("2026-11-23", 2), ...weekLogs("2026-11-30", 3)];
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
    expect(progressionSuggestion({ ...base, logs, weekTargets: { "2026-11-23": 2 } })).toMatchObject({
      direction: "up",
      change: "minutes",
      weeks: 3,
    });
  });

  it("una meta propia mayor que la del perfil hace que esa semana no cuente como cumplida", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs, weekTargets: { "2026-11-23": 4 } })).toBeNull();
  });

  it("sin deporte foco sugiere +1 día", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs, focusSportId: null })).toEqual({
      direction: "up",
      change: "days",
      from: 3,
      to: 4,
      weeks: 3,
    });
  });

  it("si el foco no tiene duración típica conocida sugiere +1 día", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs, focusSportId: "running" })).toMatchObject({
      direction: "up",
      change: "days",
      from: 3,
      to: 4,
    });
  });

  it("si +5 min supera el tope por salto (1,1 × máximo reciente) cae a +1 día", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3, "running");
    const running = { focusSportId: "running", typicalBySport: { running: 45 }, recentMaxMin: { running: 45 } };
    // floor(45 × 1,1) = 49 < 50
    expect(progressionSuggestion({ ...base, logs, ...running })).toEqual({
      direction: "up",
      change: "days",
      from: 3,
      to: 4,
      weeks: 3,
    });
  });

  it("si +5 min queda justo en el tope por salto, sí sugiere minutos", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    // floor(46 × 1,1) = 50
    const run = { ...base, focusSportId: "running", typicalBySport: { running: 45 } };
    expect(progressionSuggestion({ ...run, logs, recentMaxMin: { running: 46 } })).toMatchObject({
      change: "minutes",
      from: 45,
      to: 50,
    });
  });

  it("el máximo reciente de otro deporte no limita al foco", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs, recentMaxMin: { tennis: 10 } })).toMatchObject({
      change: "minutes",
      sportId: "swimming",
    });
  });

  it("no sugiere minutos por sobre el máximo por sesión (el menor entre las reglas y el rango de user_sports)", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    const max = Math.min(RULES.maxSessionMinutes, PROGRESSION.MAX_TYPICAL_MIN);
    const over = { swimming: max - 2 };
    expect(progressionSuggestion({ ...base, logs, typicalBySport: over })).toMatchObject({ change: "days" });
    const exact = { swimming: max - 5 };
    expect(progressionSuggestion({ ...base, logs, typicalBySport: exact })).toMatchObject({
      change: "minutes",
      to: max,
    });
  });

  it("con meta de 5 días solo puede sugerir minutos, aunque tocaran días", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 5);
    const last: LastProgression = { direction: "up", change: "minutes", sportId: "swimming", from: 40, to: 45, at: "2026-10-28" };
    expect(progressionSuggestion({ ...base, logs, targetDays: 5, last })).toEqual({
      direction: "up",
      change: "minutes",
      sportId: "swimming",
      from: 45,
      to: 50,
      weeks: 3,
    });
  });

  it("si no se puede ni minutos ni días, no sugiere nada", () => {
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 5);
    expect(progressionSuggestion({ ...base, logs, targetDays: 5, focusSportId: null })).toBeNull();
    const running = { focusSportId: "running", typicalBySport: { running: 45 }, recentMaxMin: { running: 45 } };
    expect(progressionSuggestion({ ...base, logs, targetDays: 5, ...running })).toBeNull();
  });
});

describe("progressionSuggestion — después de un cambio aceptado", () => {
  const minutesUp: LastProgression = {
    direction: "up",
    change: "minutes",
    sportId: "swimming",
    from: 45,
    to: 50,
    at: "2026-11-18", // miércoles de la semana del 16-nov
  };

  it("la semana en que se aceptó el cambio y las anteriores no cuentan para volver a subir", () => {
    const logs = weeks(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(
      progressionSuggestion({ ...base, logs, typicalBySport: { swimming: 50 }, last: minutesUp }),
    ).toBeNull();
  });

  it("tras subir minutos, la siguiente sugerencia es +1 día después de 3 semanas completas posteriores al cambio", () => {
    const logs = weeks(["2026-11-23", "2026-11-30", "2026-12-07"], 3);
    expect(
      progressionSuggestion({ ...base, logs, today: "2026-12-17", typicalBySport: { swimming: 50 }, last: minutesUp }),
    ).toEqual({ direction: "up", change: "days", from: 3, to: 4, weeks: 3 });
  });

  it("solo cuenta en `weeks` las semanas posteriores al cambio", () => {
    const last: LastProgression = { ...minutesUp, at: "2026-11-04" }; // semana del 2-nov
    const logs = weeks(["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs, typicalBySport: { swimming: 50 }, last })).toMatchObject({
      change: "days",
      weeks: 4,
    });
  });

  it("tras subir minutos, si ya hay 5 días meta vuelve a sugerir minutos", () => {
    const logs = weeks(["2026-11-23", "2026-11-30", "2026-12-07"], 5);
    expect(
      progressionSuggestion({
        ...base,
        logs,
        today: "2026-12-17",
        targetDays: 5,
        typicalBySport: { swimming: 50 },
        last: minutesUp,
      }),
    ).toEqual({ direction: "up", change: "minutes", sportId: "swimming", from: 50, to: 55, weeks: 3 });
  });

  it("tras subir días, la siguiente sugerencia vuelve a ser minutos", () => {
    const last: LastProgression = { direction: "up", change: "days", from: 2, to: 3, at: "2026-11-11" }; // semana del 9-nov
    const logs = weeks(["2026-11-16", "2026-11-23", "2026-11-30"], 3);
    expect(progressionSuggestion({ ...base, logs, last })).toEqual({
      direction: "up",
      change: "minutes",
      sportId: "swimming",
      from: 45,
      to: 50,
      weeks: 3,
    });
  });
});

describe("progressionSuggestion — bajar", () => {
  const daysUp: LastProgression = { direction: "up", change: "days", from: 3, to: 4, at: "2026-11-18" };

  it("si tras subir días se fallan las 2 últimas semanas completas, sugiere volver al valor anterior", () => {
    const logs = weeks(["2026-11-23", "2026-11-30"], 3); // meta 4: ambas falladas
    expect(progressionSuggestion({ ...base, logs, targetDays: 4, last: daysUp })).toEqual({
      direction: "down",
      change: "days",
      from: 4,
      to: 3,
      weeks: 2,
    });
  });

  it("al bajar días no incluye sportId", () => {
    const res = progressionSuggestion({ ...base, logs: [], targetDays: 4, last: daysUp });
    expect(res).not.toBeNull();
    expect(res?.sportId).toBeUndefined();
  });

  it("al bajar minutos conserva el deporte del cambio", () => {
    const last: LastProgression = { direction: "up", change: "minutes", sportId: "tennis", from: 60, to: 65, at: "2026-11-18" };
    const logs = weeks(["2026-11-23", "2026-11-30"], 1, "tennis");
    expect(
      progressionSuggestion({ ...base, logs, typicalBySport: { swimming: 45, tennis: 65 }, last }),
    ).toEqual({ direction: "down", change: "minutes", sportId: "tennis", from: 65, to: 60, weeks: 2 });
  });

  it("no sugiere bajar días si el usuario ya cambió la meta a mano", () => {
    const logs = weeks(["2026-11-23", "2026-11-30"], 1);
    expect(progressionSuggestion({ ...base, logs, targetDays: 3, last: daysUp })).toBeNull();
  });

  it("no sugiere bajar minutos si la duración típica ya no es la del cambio", () => {
    const last: LastProgression = { direction: "up", change: "minutes", sportId: "tennis", from: 60, to: 65, at: "2026-11-18" };
    const logs = weeks(["2026-11-23", "2026-11-30"], 1, "tennis");
    expect(
      progressionSuggestion({ ...base, logs, typicalBySport: { swimming: 45, tennis: 70 }, last }),
    ).toBeNull();
  });

  it("no sugiere bajar con menos de 2 semanas completas después del cambio", () => {
    const last: LastProgression = { ...daysUp, at: "2026-11-25" }; // semana del 23-nov: solo cuenta la del 30-nov
    expect(progressionSuggestion({ ...base, logs: [], targetDays: 4, last })).toBeNull();
  });

  it("la semana en curso no cuenta para bajar", () => {
    const last: LastProgression = { ...daysUp, at: "2026-11-25" };
    // 30-nov fallada y semana en curso vacía: sigue siendo solo 1 semana completa tras el cambio
    expect(progressionSuggestion({ ...base, logs: weekLogs("2026-11-30", 1), targetDays: 4, last })).toBeNull();
  });

  it("no sugiere bajar si solo una de las 2 últimas semanas se falló", () => {
    const logs = [...weekLogs("2026-11-23", 4), ...weekLogs("2026-11-30", 1)];
    expect(progressionSuggestion({ ...base, logs, targetDays: 4, last: daysUp })).toBeNull();
  });

  it("bajar tiene prioridad: una racha cumplida tras el cambio no impide revertir si fallan las 2 últimas", () => {
    const last: LastProgression = { ...daysUp, at: "2026-10-21" }; // semana del 19-oct
    const logs = [
      ...weeks(["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16"], 4),
      ...weeks(["2026-11-23", "2026-11-30"], 2),
    ];
    expect(progressionSuggestion({ ...base, logs, targetDays: 4, last })).toEqual({
      direction: "down",
      change: "days",
      from: 4,
      to: 3,
      weeks: 2,
    });
  });

  it("sin un cambio previo nunca sugiere bajar", () => {
    const logs = weeks(["2026-11-23", "2026-11-30"], 1);
    expect(progressionSuggestion({ ...base, logs, last: null })).toBeNull();
  });
});

describe("progressionSuggestion — después de una bajada", () => {
  it("si el último cambio fue bajar y vuelves a fallar, no sugiere 'volver atrás' (sería subir)", async () => {
    const { progressionSuggestion } = await import("./progression");
    const r = progressionSuggestion({
      logs: [],
      today: "2026-12-10",
      targetDays: 3,
      focusSportId: "swimming",
      typicalBySport: { swimming: 45 },
      last: { direction: "down", change: "days", from: 4, to: 3, at: "2026-11-10" },
    });
    expect(r).toBeNull();
  });
});

describe("progressionSuggestion — bordes de la revisión", () => {
  const met3 = weeks(["2026-11-30", "2026-11-23", "2026-11-16"], 3);

  it("nunca sugiere minutos sobre 240 (rango de user_sports): pasa a días", () => {
    const r = progressionSuggestion({
      ...base,
      logs: met3,
      typicalBySport: { swimming: 240 },
      recentMaxMin: { swimming: 240 },
    });
    expect(r).toEqual({ direction: "up", change: "days", from: 3, to: 4, weeks: 3 });
  });

  it("236 → 241 tampoco: el tope es 240", () => {
    const r = progressionSuggestion({ ...base, logs: met3, targetDays: 5, typicalBySport: { swimming: 236 }, recentMaxMin: { swimming: 300 } });
    expect(r).toBeNull();
  });

  it("un máximo reciente menor a 1 min se trata como sin historial (igual que el planificador)", () => {
    const r = progressionSuggestion({ ...base, logs: met3, recentMaxMin: { swimming: 0 } });
    expect(r).toMatchObject({ change: "minutes", from: 45, to: 50 });
  });

  it("un cambio en la semana actual deja sin semanas completas: no sugiere nada", () => {
    const last: LastProgression = { direction: "up", change: "minutes", sportId: "swimming", from: 40, to: 45, at: CURRENT };
    expect(progressionSuggestion({ ...base, logs: met3, last })).toBeNull();
  });

  it("un cambio con fecha futura tampoco", () => {
    const last: LastProgression = { direction: "up", change: "days", from: 2, to: 3, at: "2026-12-20" };
    expect(progressionSuggestion({ ...base, logs: met3, last })).toBeNull();
  });
});

describe("progressionSuggestion — demasiado exigente para subir", () => {
  const RECENT = ["2026-11-16", "2026-11-23", "2026-11-30"];
  /** Marca como exigentes los primeros `n` registros; el resto queda sin intensidad. */
  const withHard = (logs: SessionLog[], n: number): SessionLog[] =>
    logs.map((l, i) => (i < n ? { ...l, intensity: "hard" as const } : l));
  const recent = weeks(RECENT, 3); // 9 registros

  it("con más de 1 exigente cada 3 en las 3 últimas semanas no sugiere subir minutos ni días", () => {
    const logs = withHard(recent, 4);
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
    expect(progressionSuggestion({ ...base, logs, focusSportId: null })).toBeNull();
  });

  it("con justo 1 de cada 3 sí sugiere: los registros sin intensidad cuentan en el total", () => {
    const logs = withHard(recent, 3);
    expect(progressionSuggestion({ ...base, logs })).toMatchObject({ direction: "up", change: "minutes" });
    expect(progressionSuggestion({ ...base, logs, focusSportId: null })).toMatchObject({ direction: "up", change: "days" });
  });

  it("los registros inválidos no cuentan, ni como exigentes ni en el total", () => {
    const invalid = (intensity?: "hard"): SessionLog[] =>
      Array.from({ length: 5 }, () => ({ ...log("2026-11-30", "swimming", 0), intensity }));
    expect(progressionSuggestion({ ...base, logs: [...withHard(recent, 3), ...invalid("hard")] })).toMatchObject({ direction: "up" });
    expect(progressionSuggestion({ ...base, logs: [...withHard(recent, 4), ...invalid()] })).toBeNull();
  });

  it("lo exigente de semanas más antiguas o de la semana en curso no importa", () => {
    const older = weeks(["2026-11-02", "2026-11-09"], 3);
    const current = weekLogs(CURRENT, 3);
    const logs = [...withHard(older, 6), ...recent, ...withHard(current, 3)];
    expect(progressionSuggestion({ ...base, logs })).toMatchObject({ direction: "up", weeks: 5 });
  });

  it("las semanas antiguas suaves no compensan 3 semanas recientes demasiado exigentes", () => {
    const logs = [...weeks(["2026-11-02", "2026-11-09"], 3), ...withHard(recent, 4)];
    expect(progressionSuggestion({ ...base, logs })).toBeNull();
  });

  it("la sugerencia de bajar no cambia aunque todo haya sido exigente", () => {
    const last: LastProgression = { direction: "up", change: "days", from: 3, to: 4, at: "2026-11-18" };
    const logs = withHard(weeks(["2026-11-23", "2026-11-30"], 3), 6);
    expect(progressionSuggestion({ ...base, logs, targetDays: 4, last })).toMatchObject({ direction: "down", from: 4, to: 3 });
  });
});
