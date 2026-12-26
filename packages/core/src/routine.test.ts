import { firstWeekTargetDays, weekTargetsOf } from "./edit";
import { describe, expect, it } from "vitest";
import { windowFor } from "./calendar";
import { addDays, datesOfWeek, weekdayOf } from "./dates";
import { generatePlanV2, planBFor, validatePlanV2 } from "./planner";
import type { PlanContextV2 } from "./planner";
import { generateWeek, preferPart, ROUTINE_MAX_DAYS, withRoutineSlots } from "./routine";
import type { GenerateWeekInput, RoutineSession } from "./routine";
import { validateSetup, type DayPart, type SetupInput } from "./setup";
import type { PlannedSession, SessionStatus, SportId } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo

const fixed = (weekday: number, sportId: SportId = "swimming", part: DayPart = "morning"): RoutineSession => ({ weekday, sportId, part });
/** Lunes, miércoles y viernes de natación en la mañana. */
const LXV = [fixed(0), fixed(2), fixed(4)];

describe("withRoutineSlots", () => {
  it("une la franja de cada sesión fija, sin duplicados y en orden de día y de franja, sin mutar la entrada", () => {
    const availability: SetupInput["availability"] = [{ weekday: 4, parts: ["evening"] }, { weekday: 0, parts: ["afternoon"] }];
    const before = structuredClone(availability);
    const routine = [fixed(4), fixed(2, "swimming", "evening"), fixed(0, "swimming", "afternoon")];
    expect(withRoutineSlots(availability, routine)).toEqual([
      { weekday: 0, parts: ["afternoon"] },
      { weekday: 2, parts: ["evening"] },
      { weekday: 4, parts: ["morning", "evening"] },
    ]);
    expect(availability).toEqual(before);
  });
});

describe("preferPart", () => {
  const WINDOWS = [{ startMin: 420, endMin: 600 }, { startMin: 660, endMin: 800 }, { startMin: 1100, endMin: 1200 }];

  it("pone primero los huecos recortados a la franja y después todos los originales", () => {
    expect(preferPart(WINDOWS, "afternoon")).toEqual([{ startMin: 720, endMin: 800 }, ...WINDOWS]);
    expect(windowFor(preferPart(WINDOWS, "evening"), 60)).toEqual({ startMin: 1100, endMin: 1200 });
  });

  it("si nada cae en la franja, o la sesión no cabe ahí, quedan los originales", () => {
    expect(preferPart([WINDOWS[0]!], "evening")).toEqual([WINDOWS[0]]);
    expect(preferPart([], "morning")).toEqual([]);
    expect(windowFor(preferPart(WINDOWS, "afternoon"), 120)).toEqual({ startMin: 420, endMin: 600 });
  });
});

describe("generateWeek", () => {
  const SWIM = { sportId: "swimming", typicalDurationMin: 45 };
  const TENNIS = { sportId: "tennis", typicalDurationMin: 60 };
  const GYM = { sportId: "gym", typicalDurationMin: 30 };
  const RUN = { sportId: "running", typicalDurationMin: 45 };
  const FOOT = { sportId: "football", typicalDurationMin: 60 };

  type Input = Omit<Partial<GenerateWeekInput>, "context"> & { context?: Partial<PlanContextV2> };
  const full = (o: Input): GenerateWeekInput => ({
    targetDays: 3, sports: [SWIM, TENNIS, GYM], routine: LXV, ...o,
    context: { weekStart: MON, fromDate: MON, availableDates: datesOfWeek(MON), ...o.context },
  });
  const gen = (o: Input = {}) => generateWeek(full(o));
  const had = (i: number, status: SessionStatus = "done", sportId: SportId = "swimming"): PlannedSession => ({
    date: D(i), sportId, durationMin: 45, intensity: "moderate", status,
  });
  const routineReason = (s: PlannedSession) => (s.reasons ?? []).find((r) => r.code === "routine" || r.code === "routine_moved");
  const dates = (r: { sessions: PlannedSession[] }) => r.sessions.map((s) => s.date);
  const inPlace = (sportId: SportId = "swimming") => ({ code: "routine", sportId });
  const movedFrom = (weekday: number, sportId: SportId = "swimming") => ({ code: "routine_moved", sportId, weekday });

  it("sin sesiones fijas es exactamente generatePlanV2", () => {
    for (const routine of [undefined, null, []]) {
      const base = full({ routine: undefined, targetDays: 4, focusSportId: "swimming", existingSessions: [had(0)], context: { fromDate: D(1) } });
      expect(generateWeek({ ...base, routine })).toEqual(generatePlanV2(base));
    }
  });

  it("pone cada sesión fija en su día, con su deporte y su duración típica", () => {
    const r = gen({ routine: [fixed(4, "gym"), fixed(0), fixed(2, "tennis")] });
    expect(r.shortBy).toBe(0);
    expect(r.sessions.map((s) => [s.date, s.sportId, s.durationMin, s.status])).toEqual([
      [D(0), "swimming", 45, "pending"], [D(2), "tennis", 60, "pending"], [D(4), "gym", 30, "pending"],
    ]);
    expect(r.sessions.map(routineReason)).toEqual([inPlace(), inPlace("tennis"), inPlace("gym")]);
  });

  it.each<[string, Partial<PlanContextV2>, number]>([
    ["el tope de 30 días", { recentMaxMin: { running: 30 } }, 30],
    ["el hueco del día", { freeMinutes: { [D(0)]: 35 } }, 35],
    ["un examen", { lightDates: [D(0)] }, 30],
  ])("recorta la duración por %s", (_name, context, expected) => {
    const { sessions } = gen({ targetDays: 1, sports: [RUN], routine: [fixed(0, "running")], context });
    expect(sessions.map((s) => [s.date, s.durationMin])).toEqual([[D(0), expected]]);
  });

  it("una sesión fija nunca es la larga, aunque el foco y el tope lo permitan", () => {
    const { sessions } = gen({ sports: [SWIM], focusSportId: "swimming", context: { recentMaxMin: { swimming: 60 } } });
    expect(sessions).toHaveLength(3);
    for (const s of sessions) {
      expect(s.purpose).not.toBe("long");
      expect(s.durationMin).toBe(45);
    }
  });

  it.each<[string, Input]>([
    ["su día ya pasó", { existingSessions: [had(0), had(2, "pending")], context: { fromDate: D(3) } }],
    ["está omitida", { existingSessions: [had(0), had(2, "skipped")], context: { fromDate: D(2) } }],
    ["su día no está disponible", { existingSessions: [had(0)], context: { availableDates: [0, 3, 4, 5, 6].map(D), fromDate: D(1) } }],
    ["ese día estás fuera de casa", { existingSessions: [had(0)], context: { fromDate: D(1), awayDates: [D(2)], placeBoundSports: ["swimming"] } }],
  ])("reubica la del miércoles con el mismo deporte en el día más separado: %s", (_name, input) => {
    const r = gen(input);
    expect(r.sessions.map((s) => [s.date, s.sportId])).toEqual([[D(4), "swimming"], [D(6), "swimming"]]);
    expect(r.sessions.map(routineReason)).toEqual([inPlace(), movedFrom(2)]);
    expect(r.shortBy).toBe(0);
  });

  it("un partido que no cabe entero en su día se reubica sin acortarlo", () => {
    const { sessions } = gen({ routine: [fixed(0), fixed(2, "tennis"), fixed(4)], context: { freeMinutes: { [D(2)]: 40 } } });
    const tennis = sessions.filter((s) => s.sportId === "tennis");
    expect(tennis.map((s) => [s.date, s.durationMin, routineReason(s)])).toEqual([[D(6), 60, movedFrom(2, "tennis")]]);
  });

  it("si la perdida no se puede reubicar con su deporte, otro deporte llena el cupo", () => {
    const r = gen({ sports: [SWIM, RUN], context: { awayDates: [1, 2, 3, 4, 5, 6].map(D), placeBoundSports: ["swimming"] } });
    expect(r.sessions.map((s) => s.sportId)).toEqual(["swimming", "running", "running"]);
    expect(r.sessions.map(routineReason)).toEqual([inPlace(), undefined, undefined]);
    expect(r.shortBy).toBe(0);
  });

  it("si no quedan días, no usa el de otra sesión fija y dice cuántos faltan", () => {
    const r = gen({ context: { availableDates: [D(0), D(2)] } });
    expect(dates(r)).toEqual([D(0), D(2)]);
    expect(r.shortBy).toBe(1);
  });

  it("si no caben todas, van primero las que siguen en su día y después las perdidas", () => {
    const r = gen({ targetDays: 2, context: { fromDate: D(1) } });
    expect(dates(r)).toEqual([D(2), D(4)]);
    expect(r.sessions.map(routineReason)).toEqual([inPlace(), inPlace()]);
  });

  it("con la meta casi cumplida, tiene prioridad el día que ya estaba en el plan", () => {
    const r = gen({ targetDays: 2, existingSessions: [had(0)], plannedDates: [D(4)], context: { fromDate: D(1) } });
    expect(dates(r)).toEqual([D(4)]);
    expect(r.shortBy).toBe(0);
  });

  it("una sesión que ya se había movido al sábado no vuelve al miércoles", () => {
    const r = gen({ existingSessions: [had(0)], plannedDates: [D(4), D(5)], context: { fromDate: D(1) } });
    expect(dates(r)).toEqual([D(4), D(5)]);
    expect(r.sessions.map(routineReason)).toEqual([inPlace(), movedFrom(2)]);
  });

  it("un día con sesión conservada o ya entrenado da por cumplida su sesión fija", () => {
    const r = gen({ existingSessions: [had(0, "pending", "tennis")], trainedDates: [D(2)] });
    expect(dates(r)).toEqual([D(4)]);
    expect(r.shortBy).toBe(0);
  });

  it("si la meta es mayor que las fijas, el motor agrega el resto alrededor", () => {
    const r = gen({ targetDays: 4, routine: [fixed(0), fixed(3)] });
    expect(new Set(dates(r)).size).toBe(4);
    expect(dates(r)).toEqual([...dates(r)].sort());
    expect(r.sessions.filter(routineReason).map((s) => [s.date, routineReason(s)])).toEqual([[D(0), inPlace()], [D(3), inPlace()]]);
    expect(r.shortBy).toBe(0);
  });

  it("nunca ocupa más de 6 días de la semana", () => {
    const r = gen({ targetDays: 7, routine: [0, 1, 2, 3, 4, 5].map((w) => fixed(w)) });
    expect(dates(r)).toEqual([0, 1, 2, 3, 4, 5].map(D));
    expect(r.shortBy).toBe(1);
  });

  it("respeta la intensidad del motor: 1 exigente cada 3, solo del foco, y suave el día siguiente", () => {
    const { sessions } = gen({ routine: [fixed(0, "tennis"), fixed(2), fixed(3, "gym")], focusSportId: "swimming" });
    expect(sessions.map((s) => s.intensity)).toEqual(["moderate", "hard", "easy"]);
    expect(sessions[2]!.purpose).toBe("recovery");
  });

  it("no pone exigentes en días cargados ni antes de un examen, y al empezar todo es suave", () => {
    for (const context of [{ noHardDates: datesOfWeek(MON) }, { lightDates: datesOfWeek(MON) }])
      expect(gen({ context }).sessions.map((s) => s.intensity)).not.toContain("hard");
    const { sessions } = gen({ starting: true });
    expect(sessions.map((s) => s.intensity)).toEqual(["easy", "easy", "easy"]);
  });

  it("el fútbol fijo lleva plan B si hay uno, y va igual si no lo hay", () => {
    const withB = full({ targetDays: 1, sports: [FOOT, RUN], routine: [fixed(5, "football")] });
    const alt = planBFor("football", D(5), withB);
    expect(alt).toEqual({ sportId: "running", durationMin: 45 });
    expect(generateWeek(withB).sessions).toMatchObject([{ date: D(5), sportId: "football", alt }]);

    const { sessions } = generateWeek({ ...withB, sports: [FOOT, TENNIS], partnerSports: ["tennis"] });
    expect(sessions).toMatchObject([{ date: D(5), sportId: "football", durationMin: 60 }]);
    expect(sessions[0]!.alt).toBeUndefined();
  });

  it("ignora fijas con día inválido, deporte no elegido o día repetido (vale la primera)", () => {
    const valid = [fixed(0), fixed(3, "gym")];
    const noise = [fixed(7), fixed(-1), fixed(1.5), fixed(2, "running"), fixed(0, "tennis")];
    expect(gen({ targetDays: 2, routine: [...valid, ...noise] })).toEqual(gen({ targetDays: 2, routine: valid }));
    expect(gen({ targetDays: 2, routine: [...valid, ...noise] }).sessions.map((s) => s.sportId)).toEqual(["swimming", "gym"]);
  });

  it("en todas las combinaciones respeta la meta y los días, y pasa la validación", () => {
    const ROUTINES = [LXV, [fixed(0), fixed(1, "tennis"), fixed(2), fixed(3, "gym"), fixed(4), fixed(5, "tennis")], [fixed(5, "tennis"), fixed(6)]];
    const AVAILABLE = [[0, 1, 2, 3, 4, 5, 6], [0, 2, 4], [1, 3, 5, 6], []];
    const CALENDARS: Partial<PlanContextV2>[] = [
      {},
      { awayDates: [D(4), D(5)], placeBoundSports: ["swimming", "tennis"], noHardDates: [D(2)] },
      { lightDates: [0, 1, 2, 3].map(D), freeMinutes: { [D(1)]: 40, [D(4)]: 30 }, recentMaxMin: { swimming: 30, tennis: 70 } },
      { prevHardDate: D(-1), recentMaxMin: { swimming: 60 } },
    ];
    const HISTORY: PlannedSession[][] = [[], [{ ...had(0), intensity: "hard" }, had(2, "skipped")]];
    const failures: string[] = [];
    let total = 0;
    for (const [ri, routine] of ROUTINES.entries())
      for (const [ai, available] of AVAILABLE.entries())
        for (const [ci, calendar] of CALENDARS.entries())
          for (const [hi, existingSessions] of HISTORY.entries())
            for (const focusSportId of [null, "swimming"])
              for (let from = 0; from < 7; from++)
                for (let targetDays = 1; targetDays <= 7; targetDays++) {
                  const input = full({
                    routine, targetDays, focusSportId, existingSessions, context: { ...calendar, availableDates: available.map(D), fromDate: D(from) },
                  });
                  const { sessions, shortBy } = generateWeek(input);
                  total += sessions.length;
                  const kept = existingSessions.filter((s) => s.status === "done").length;
                  const typical = (s: PlannedSession) => input.sports.find((x) => x.sportId === s.sportId)!.typicalDurationMin;
                  const ok =
                    validatePlanV2([...existingSessions, ...sessions], input.context).ok &&
                    kept + sessions.length <= Math.max(kept, Math.min(targetDays, ROUTINE_MAX_DAYS)) &&
                    shortBy === Math.max(0, targetDays - kept - sessions.length) &&
                    new Set([...existingSessions, ...sessions].map((s) => s.date)).size === existingSessions.length + sessions.length &&
                    sessions.every((s) => {
                      const why = routineReason(s);
                      if (!why) return true;
                      const home = routine.find((x) => x.weekday === (why.code === "routine_moved" ? why.weekday : weekdayOf(s.date)));
                      return home?.sportId === s.sportId && s.purpose !== "long" && s.durationMin <= typical(s);
                    });
                  if (!ok) failures.push(`rutina ${ri}, días ${ai}, calendario ${ci}, historia ${hi}, foco ${focusSportId}, desde ${from}, meta ${targetDays}`);
                }
    expect(failures).toEqual([]);
    expect(total).toBeGreaterThan(0);
  });
});

describe("validateSetup — sesiones fijas", () => {
  const setup = (extra: Partial<SetupInput> = {}): SetupInput => ({
    targetDaysPerWeek: 3,
    focusSportId: null,
    sports: [{ sportId: "swimming", typicalDurationMin: 45 }],
    availability: [0, 2, 4, 5].map((weekday) => ({ weekday, parts: ["morning"] })),
    ...extra,
  });

  it("sin el campo o en null no cambia nada, y una rutina válida pasa sin avisos", () => {
    for (const input of [setup(), setup({ availability: [] }), setup({ targetDaysPerWeek: 7 })])
      for (const routine of [undefined, null]) expect(validateSetup({ ...input, routine })).toEqual(validateSetup(input));
    expect(validateSetup(setup({ routine: LXV }))).toEqual({ ok: true, errors: [], warnings: [] });
  });

  it.each<[string, Partial<SetupInput>, string, string]>([
    ["lista vacía", { routine: [] }, "no_routine", "routine"],
    ["más de 6 días", { routine: [0, 1, 2, 3, 4, 5, 6].map((w) => fixed(w)), targetDaysPerWeek: 7 }, "routine_no_rest", "routine"],
    ["deporte no elegido", { routine: [fixed(0, "tennis")] }, "routine_sport_not_chosen", "routine"],
    ["día repetido", { routine: [fixed(0), fixed(0, "swimming", "evening")] }, "invalid_routine", "routine"],
    ["día fuera de rango", { routine: [fixed(7)] }, "invalid_routine", "routine"],
    ["franja desconocida", { routine: [fixed(0, "swimming", "night" as DayPart)] }, "invalid_routine", "routine"],
    ["meta menor que las fijas", { routine: LXV, targetDaysPerWeek: 2 }, "target_below_routine", "frequency"],
  ])("rechaza: %s", (_name, extra, code, field) => {
    const r = validateSetup(setup(extra));
    expect(r.ok).toBe(false);
    expect(r.errors).toContainEqual(expect.objectContaining({ code, field }));
  });

  it("acepta exactamente 6 días fijos", () => {
    expect(ROUTINE_MAX_DAYS).toBe(6);
    expect(validateSetup(setup({ routine: [0, 1, 2, 3, 4, 5].map((w) => fixed(w)), targetDaysPerWeek: 6 })).errors).toEqual([]);
  });

  it("evalúa los horarios ya unidos y avisa si no queda ningún día para recuperar", () => {
    const r = validateSetup(setup({ routine: LXV, availability: [] }));
    expect(r).toMatchObject({ ok: true, errors: [] });
    expect(r.warnings).toEqual([expect.objectContaining({ code: "no_recovery_slots", field: "availability" })]);
    const withSaturday = validateSetup(setup({ routine: LXV, availability: [{ weekday: 5, parts: ["morning"] }] }));
    expect(withSaturday.warnings).toEqual([]);
  });
});

describe("generateWeek — días liberados y primera semana (ADR 0047)", () => {
  const MONDAY = "2026-12-07";
  const day = (i: number) => addDays(MONDAY, i);
  const fixed = [0, 2, 4].map((weekday) => ({ weekday, sportId: "swimming", part: "morning" as const }));
  // El lunes quedó omitido y hoy es martes.
  const week = (o: { target: number; planned: number[]; open?: number[]; own?: number[] }) =>
    generateWeek({
      targetDays: o.target,
      sports: [{ sportId: "swimming", typicalDurationMin: 45 }],
      routine: fixed,
      plannedDates: o.planned.map(day),
      context: { weekStart: MONDAY, fromDate: day(1), availableDates: (o.open ?? [0, 1, 2, 3, 4, 5, 6]).map(day) },
      existingSessions: [
        { date: day(0), sportId: "swimming", durationMin: 45, intensity: "moderate", status: "skipped" },
        ...(o.own ?? []).map((i) => ({ date: day(i), sportId: "swimming", durationMin: 45, intensity: "moderate" as const, status: "pending" as const, editedByUser: true })),
      ],
    }).sessions.map((s) => s.date);

  it("un miércoles quitado no vuelve aunque hayas fallado el lunes", () => {
    const dates = week({ target: 2, planned: [4] });
    expect(dates).toHaveLength(2);
    expect(dates).toContain(day(4));
    expect(dates).not.toContain(day(2));
  });

  it("un miércoles que moviste al jueves tampoco vuelve", () => {
    const dates = week({ target: 3, planned: [4], own: [3] });
    expect(dates).toHaveLength(2);
    expect(dates).not.toContain(day(2));
  });

  it("sin otro horario, el día que quedó libre se vuelve a usar", () => {
    expect(week({ target: 3, planned: [4], open: [0, 2, 4] })).toEqual([day(2), day(4)]);
  });

  it("la primera semana cuenta al menos los días que quedaban de tu plan", () => {
    const thursday = day(3);
    expect(firstWeekTargetDays(3, thursday)).toBe(2);
    expect(firstWeekTargetDays(3, thursday, [4, 5, 6])).toBe(3);
    expect(firstWeekTargetDays(3, thursday, [0, 2, 4])).toBe(2);
    expect(weekTargetsOf(4, thursday, [{ weekStart: MONDAY, adjust: -1 }], [4, 5, 6])).toEqual({ [MONDAY]: 2 });
  });
});
