import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import type { GymRow } from "./gym";
import { musclesByDate, overlapOf, type MuscleGroup } from "./muscles";
import { buildPlanContextV2 } from "./plan-context";
import { generatePlanV2, validatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { ISODate, PlannedSession, SessionLog, SportId } from "./types";

// El motor usa los músculos principales de cada deporte para ordenar la semana y para repartir los turnos de rotación.
// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo; negativos = semana anterior
const WEEK = datesOfWeek(MON);
const MON_WED_FRI = [D(0), D(2), D(4)];
const MON_TUE_WED = [D(0), D(1), D(2)];

const UPPER: MuscleGroup[] = ["chest", "back", "shoulders", "arms"]; // natación
const LEGS: MuscleGroup[] = ["glutes", "quads", "hamstrings", "calves"]; // trote y fútbol

type Reason = { code: string; [k: string]: unknown };

const S = (sportId: string, typicalDurationMin: number) => ({ sportId, typicalDurationMin });
const RUNNING = S("running", 40);
const SWIMMING = S("swimming", 45);
const TENNIS = S("tennis", 60);
const HIKING = S("hiking", 120);
const FOOTBALL = S("football", 90);
const YOGA = S("yoga", 30);

type GenOverrides = Partial<Omit<GeneratePlanV2Input, "context">> & { context?: Partial<PlanContextV2> };
const gen = (o: GenOverrides): PlannedSession[] =>
  generatePlanV2({
    targetDays: 3,
    sports: [RUNNING, SWIMMING],
    ...o,
    context: { weekStart: MON, fromDate: MON, availableDates: WEEK, ...o.context },
  }).sessions;

const sportsByDate = (xs: PlannedSession[]) => xs.map((s) => [s.date, s.sportId]);
const reasonsOf = (s: PlannedSession | undefined) => (s?.reasons ?? []) as unknown as Reason[];
const codes = (xs: PlannedSession[]) => xs.flatMap((s) => reasonsOf(s).map((r) => r.code));
const session = (date: ISODate, sportId: SportId, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId, durationMin: 40, intensity: "moderate", status: "done", ...extra,
});
const log = (date: ISODate, sportId: SportId, durationMin = 45): SessionLog => ({ date, sportId, durationMin, source: "manual" });
const row = (exercise: string): GymRow => ({ exercise, sets: 3, reps: 10, kg: 20 });

describe("overlapOf — grupos en común", () => {
  it("cuenta los grupos que están en ambas listas, sin importar el orden; con una vacía es 0", () => {
    expect(overlapOf(LEGS, ["calves", "shoulders", "quads"])).toBe(2);
    expect(overlapOf(LEGS, LEGS)).toBe(4);
    expect(overlapOf(UPPER, LEGS)).toBe(0);
    expect(overlapOf([], LEGS)).toBe(0);
  });
});

describe("musclesByDate — lo que trabajaste cada día", () => {
  it("une los deportes del mismo día, solo con grupos principales y en el orden de MUSCLE_GROUPS", () => {
    const logs = [log(D(0), "running"), log(D(0), "swimming"), log(D(1), "tennis")];
    expect(musclesByDate(logs, [], D(0), D(6))).toEqual({
      [D(0)]: [...UPPER, ...LEGS],
      [D(1)]: ["shoulders", "core", "quads", "calves"],
    });
  });

  it("incluye ambos extremos del rango e ignora lo de afuera, los registros inválidos y los días sin registros", () => {
    const logs = [log(D(0), "running"), log(D(1), "swimming"), log(D(2), "swimming", 0), log(D(3), "running"), log(D(4), "running")];
    expect(musclesByDate(logs, [], D(1), D(3))).toEqual({ [D(1)]: UPPER, [D(3)]: LEGS });
    expect(musclesByDate([], [], D(0), D(6))).toEqual({});
  });

  it("en el gimnasio usa los ejercicios; sin ejercicios o con peso corporal el día aparece vacío", () => {
    const logs = [log(D(0), "gym"), log(D(1), "gym"), log(D(2), "bodyweight")];
    const gym = [{ date: D(0), rows: [row("Curl de bíceps")] }];
    expect(musclesByDate(logs, gym, D(0), D(6))).toEqual({ [D(0)]: ["arms"], [D(1)]: [], [D(2)]: [] });
  });
});

describe("buildPlanContextV2 — musclesByDate", () => {
  const build = (logs: SessionLog[], gym?: { date: ISODate; rows: GymRow[] }[]) =>
    buildPlanContextV2({ weekStart: MON, today: D(2), calendar: { availableDates: WEEK }, logs, gym }).context.musclesByDate;

  it("cubre desde hace 7 días hasta hoy, ambos incluidos, y usa los ejercicios del gimnasio", () => {
    const logs = [log(D(-6), "running"), log(D(-5), "swimming"), log(D(1), "gym"), log(D(2), "running"), log(D(3), "swimming")];
    expect(build(logs, [{ date: D(1), rows: [row("Curl de bíceps")] }])).toEqual({ [D(-5)]: UPPER, [D(1)]: ["arms"], [D(2)]: LEGS });
  });

  it("siempre viene: sin registros es un objeto vacío, y sin `gym` el gimnasio queda sin grupos", () => {
    expect(build([])).toEqual({});
    expect(build([log(D(1), "gym")])).toEqual({ [D(1)]: [] });
  });
});

describe("generatePlanV2 — orden de la semana según músculos", () => {
  it("si trotaste el domingo, el lunes va natación; las sesiones movidas dicen zone", () => {
    // Por defecto: trote, natación, trote.
    const sessions = gen({ context: { availableDates: MON_WED_FRI, musclesByDate: { [D(-1)]: LEGS } } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(2), "running"], [D(4), "running"]]);
    expect(sessions.map((s) => reasonsOf(s).some((r) => r.code === "zone"))).toEqual([true, true, false]);
  });

  it.each([
    ["nadaste el domingo", { [D(-1)]: UPPER }],
    ["trotaste el sábado, que no es el día anterior", { [D(-2)]: LEGS }],
    ["el domingo no se sabe qué trabajaste", { [D(-1)]: [] }],
  ])("si %s, no se mueve nada", (_name, muscles) => {
    const sessions = gen({ context: { availableDates: MON_WED_FRI, musclesByDate: muscles } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(2), "swimming"], [D(4), "running"]]);
    expect(codes(sessions)).not.toContain("zone");
  });

  it("el tenis también cuenta: no va dos días seguidos si la natación cabe al medio", () => {
    // Tenis-tenis repite 4 grupos; tenis-natación solo hombros.
    const sessions = gen({ focusSportId: "tennis", sports: [TENNIS, SWIMMING], context: { availableDates: MON_TUE_WED } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "tennis"], [D(1), "swimming"], [D(2), "tennis"]]);
  });

  it("entre órdenes igual de buenos elige el que cambia menos días", () => {
    // Por defecto: trote, trekking, natación. Trote-natación-trekking cambia 2 días; trekking-natación-trote, 3.
    const sessions = gen({ sports: [RUNNING, HIKING, SWIMMING], context: { availableDates: MON_TUE_WED } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(1), "swimming"], [D(2), "hiking"]]);
  });

  it("lo que de verdad hiciste manda sobre el deporte de la sesión", () => {
    const tueWed = (sportId: SportId, muscles?: MuscleGroup[]) =>
      gen({
        focusSportId: "running",
        existingSessions: [session(D(0), sportId)],
        context: { availableDates: [D(1), D(2)], ...(muscles ? { musclesByDate: { [D(0)]: muscles } } : {}) },
      }).map((s) => s.sportId);
    // Gimnasio: sin ejercicios no hay grupos; con sentadillas y puente de cadera sí cargó piernas.
    expect(tueWed("gym")).toEqual(["running", "swimming"]);
    expect(tueWed("gym", ["glutes", "quads"])).toEqual(["swimming", "running"]);
    // Fútbol planificado, pero hiciste el plan B (natación): el martes se puede trotar.
    expect(tueWed("football")).toEqual(["swimming", "running"]);
    expect(tueWed("football", UPPER)).toEqual(["running", "swimming"]);
  });

  it("no reordena si eso quitaría la sesión exigente", () => {
    const run = (noHardDates: ISODate[]) =>
      gen({ focusSportId: "running", context: { availableDates: MON_WED_FRI, noHardDates, musclesByDate: { [D(-1)]: LEGS } } });
    expect(run([]).map((s) => s.sportId)).toEqual(["swimming", "running", "running"]);
    // Solo el lunes admite exigente, y la exigente es del foco: el trote se queda ahí.
    const kept = run([D(2), D(4)]);
    expect(kept.map((s) => s.sportId)).toEqual(["running", "running", "swimming"]);
    expect(kept[0]!.intensity).toBe("hard");
  });
});

describe("generatePlanV2 — qué deporte recibe el turno según músculos", () => {
  it("foco trote con 2 sesiones: la otra es natación y no trekking, con razón muscles (razones exactas)", () => {
    const o: GenOverrides = { targetDays: 2, focusSportId: "running", sports: [RUNNING, HIKING, SWIMMING] };
    // Sin musclesByDate manda la preferencia, como siempre.
    expect(gen(o).map((s) => s.sportId)).toEqual(["running", "hiking"]);
    const sessions = gen({ ...o, context: { musclesByDate: {} } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(6), "swimming"]]);
    expect(reasonsOf(sessions[1])).toEqual([
      { code: "spread" },
      { code: "variety", sportId: "swimming" },
      { code: "muscles", sportId: "swimming", groups: UPPER },
      { code: "moderate" },
    ]);
  });

  it("si todos los deportes caben, se mantiene el orden de preferencia y no hay razón muscles", () => {
    const sessions = gen({ sports: [RUNNING, HIKING, SWIMMING], context: { musclesByDate: {} } });
    expect(sessions.map((s) => s.sportId)).toEqual(["running", "hiking", "swimming"]);
    expect(codes(sessions)).not.toContain("muscles");
  });

  it("los turnos van en el orden en que se eligen, y lo que la preferencia ya elegía no lleva muscles", () => {
    // Pantorrillas ya cubiertas: natación 4/4, trote 3/4, trekking 2/3. Tras natación, trote.
    const sessions = gen({ targetDays: 2, sports: [RUNNING, HIKING, SWIMMING], context: { musclesByDate: { [D(-3)]: ["calves"] } } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(6), "running"]]);
    expect(reasonsOf(sessions[0])).toContainEqual({ code: "muscles", sportId: "swimming", groups: UPPER });
    expect(codes([sessions[1]!])).not.toContain("muscles");
  });

  it("lo trabajado hace 7 días cuenta como cubierto; hace 8, no", () => {
    const run = (date: ISODate) => gen({ targetDays: 1, context: { musclesByDate: { [date]: LEGS } } })[0]!;
    expect(run(D(-7)).sportId).toBe("swimming");
    expect(run(D(-8)).sportId).toBe("running");
  });

  it("las sesiones que siguen en la semana cuentan como cubiertas; las omitidas, no", () => {
    const run = (status: PlannedSession["status"], targetDays: number) =>
      gen({ targetDays, existingSessions: [session(D(3), "running", { status })], context: { musclesByDate: {} } }).map((s) => s.sportId);
    expect(run("pending", 2)).toEqual(["swimming"]);
    expect(run("skipped", 1)).toEqual(["running"]);
  });

  it("los turnos de retomar cuentan como cubiertos", () => {
    // Retomar trekking cubre glúteos, cuádriceps y pantorrillas: el otro turno es natación y no trote.
    const sessions = gen({
      targetDays: 2,
      sports: [RUNNING, HIKING, SWIMMING],
      lastDoneBySport: { hiking: D(-20) },
      context: { musclesByDate: {} },
    });
    expect(sessions.map((s) => s.sportId)).toEqual(["hiking", "swimming"]);
    expect(reasonsOf(sessions[0])[1]).toEqual({ code: "resume", sportId: "hiking", days: 20 });
  });

  it("compara la fracción sin cubrir, no la cantidad, y la razón nombra solo los grupos sin cubrir", () => {
    const one = (sports: GeneratePlanV2Input["sports"], muscles: MuscleGroup[]) =>
      gen({ targetDays: 1, sports, context: { musclesByDate: { [D(-3)]: muscles } } })[0];
    // Con hombros cubiertos, a tenis le faltan 3 de 4 y a trekking 3 de 3.
    expect(one([TENNIS, HIKING], ["shoulders"])?.sportId).toBe("hiking");
    const tennis = one([RUNNING, TENNIS], LEGS);
    expect(tennis?.sportId).toBe("tennis");
    expect(reasonsOf(tennis)).toContainEqual({ code: "muscles", sportId: "tennis", groups: ["shoulders", "core"] });
  });

  it("un deporte sin músculos conocidos vale 0; si todos empatan en 0, manda la preferencia", () => {
    const run = (muscles: Record<ISODate, MuscleGroup[]>) => gen({ targetDays: 1, sports: [YOGA, RUNNING], context: { musclesByDate: muscles } });
    expect(run({})[0]!.sportId).toBe("running");
    const tie = run({ [D(-3)]: LEGS });
    expect(tie[0]!.sportId).toBe("yoga");
    expect(codes(tie)).not.toContain("muscles");
  });

  it("el fútbol elegido por músculos lleva plan B (muscles va antes); sin plan B ese día, no aparece", () => {
    const [football] = gen({
      targetDays: 1,
      sports: [SWIMMING, FOOTBALL],
      partnerSports: ["football"],
      context: { musclesByDate: { [D(-3)]: UPPER } },
    });
    expect(football).toMatchObject({ sportId: "football", alt: { sportId: "swimming", durationMin: 45 } });
    expect(reasonsOf(football).map((r) => r.code)).toEqual(["spread", "rotation", "muscles", "plan_b", "moderate"]);

    // Fuera de casa no hay piscina, que era el único plan B posible: va tenis, sin razón muscles.
    const sessions = gen({
      targetDays: 1,
      sports: [TENNIS, SWIMMING, FOOTBALL],
      partnerSports: ["football", "tennis"],
      context: { availableDates: [D(0)], awayDates: [D(0)], placeBoundSports: ["swimming"], musclesByDate: { [D(-3)]: [...UPPER, "core"] } },
    });
    expect(sessions.map((s) => s.sportId)).toEqual(["tennis"]);
    expect(codes(sessions)).not.toContain("muscles");
  });
});

describe("propiedad: los músculos cambian qué y en qué orden, nunca cuánto ni cuándo", () => {
  it("200 semanas al azar: mismos días, plan válido, determinista y sin perder exigentes", () => {
    let seed = 20261211;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
    const x = (id: string) => `x_${id}`;
    const hard = (xs: PlannedSession[]) => xs.filter((s) => s.intensity === "hard").length;
    let withMuscles = 0;

    for (let n = 0; n < 200; n++) {
      const chosen = ["running", "hiking", "swimming", "tennis", "football", "gym"].filter(() => rnd() < 0.7);
      if (!chosen.some((id) => id !== "football")) continue;
      const sports = chosen.map((id) => S(id, pick([30, 45, 60, 90])));
      const focusSportId = rnd() < 0.7 ? pick(chosen) : null;
      const targetDays = pick([1, 2, 3, 4, 5, 6]);
      // La mitad de las veces la semana va empezada: el lunes ya se entrenó.
      const existing = rnd() < 0.5 ? [session(D(0), pick(chosen))] : [];
      const past = [-7, -5, -3, -1].filter(() => rnd() < 0.5).map((i) => [D(i), pick([UPPER, LEGS, ["core"], []] as MuscleGroup[][])]);
      const ctx: PlanContextV2 = {
        weekStart: MON,
        fromDate: existing.length ? D(1) : MON,
        availableDates: WEEK.filter(() => rnd() < 0.8),
        noHardDates: WEEK.filter(() => rnd() < 0.2),
      };
      const muscleCtx: PlanContextV2 = { ...ctx, musclesByDate: Object.fromEntries(past) as Record<ISODate, MuscleGroup[]> };
      const input = { targetDays, sports, focusSportId, partnerSports: ["football"], existingSessions: existing };

      const plan = generatePlanV2({ ...input, context: muscleCtx }).sessions;
      const without = generatePlanV2({ ...input, context: ctx }).sessions;
      // Los mismos deportes con nombres sin músculos conocidos: el orden por defecto, sin mover nada.
      const base = generatePlanV2({
        ...input,
        sports: sports.map((s) => ({ ...s, sportId: x(s.sportId) })),
        focusSportId: focusSportId && x(focusSportId),
        existingSessions: existing.map((s) => ({ ...s, sportId: x(s.sportId) })),
        context: ctx,
      }).sessions;

      expect(plan.map((s) => s.date), `caso ${n}`).toEqual(without.map((s) => s.date));
      expect(hard(plan), `caso ${n}`).toBeGreaterThanOrEqual(hard(base));
      expect(validatePlanV2([...existing, ...plan], muscleCtx), `caso ${n}`).toMatchObject({ ok: true, blocks: [], warnings: [] });
      expect(generatePlanV2({ ...input, context: muscleCtx }).sessions, `caso ${n}`).toEqual(plan);
      for (const s of plan) {
        if (s.sportId === "football") expect(s.alt, `caso ${n}`).toBeDefined();
        const muscles = reasonsOf(s).find((r) => r.code === "muscles");
        if (!muscles) continue;
        withMuscles++;
        expect(muscles.sportId, `caso ${n}`).toBe(s.sportId);
        expect(muscles.groups, `caso ${n}`).not.toEqual([]);
      }
    }
    expect(withMuscles).toBeGreaterThan(0);
  });
});

describe("qué cuenta como trabajado: el registro manda sobre lo planificado", () => {
  it("si hiciste el plan B del fútbol (natación), las piernas siguen descansadas", () => {
    const sessions = gen({
      targetDays: 2,
      sports: [TENNIS, RUNNING, SWIMMING, FOOTBALL],
      existingSessions: [session(D(0), "football")],
      context: { fromDate: D(1), musclesByDate: { [D(0)]: UPPER } },
    });
    expect(sessions.map((s) => s.sportId)).toEqual(["running"]);
  });
});
