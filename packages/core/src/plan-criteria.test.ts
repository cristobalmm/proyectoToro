import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import * as planner from "./planner";
import { generatePlanV2, PLAN_V2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { PlannedSession, SportId } from "./types";

// Criterios nuevos para elegir el deporte de cada sesión (ADR 0021 P4a): retomar, fortalecimiento, variedad y zona
// del cuerpo. Los días, la intensidad, la duración y el plan B del fútbol no cambian.
// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);
/** Fecha `n` días antes del lunes (fromDate por defecto). */
const ago = (n: number) => addDays(MON, -n);

// Hasta que exista el contrato en types.ts/planner.ts, se tipa aquí lo que se espera.
type Reason = { code: string; [k: string]: unknown };
type Session = PlannedSession & { alt?: { sportId: SportId; durationMin: number } };

const context = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON,
  fromDate: MON,
  availableDates: WEEK,
  ...extra,
});

const S = (sportId: string, typicalDurationMin: number) => ({ sportId, typicalDurationMin });
const RUNNING = S("running", 40);
const SWIMMING = S("swimming", 45);
const TENNIS = S("tennis", 60);
const HIKING = S("hiking", 120);
const GYM = S("gym", 50);
const BODYWEIGHT = S("bodyweight", 25);
const FOOTBALL = S("football", 90);
const YOGA = S("yoga", 30);

type GenOverrides = Partial<Omit<GeneratePlanV2Input, "context">> & {
  context?: Partial<PlanContextV2>;
  lastDoneBySport?: Partial<Record<SportId, string>>;
};
const gen = (o: GenOverrides = {}) => {
  const r = generatePlanV2({ targetDays: 3, sports: [SWIMMING, TENNIS], ...o, context: context(o.context) } as GeneratePlanV2Input);
  return { ...r, sessions: r.sessions as Session[] };
};

const reasonsOf = (s: Session): Reason[] => {
  expect(s.reasons, `la sesión del ${s.date} no trae razones`).toBeDefined();
  return s.reasons as unknown as Reason[];
};
const codesOf = (s: Session) => reasonsOf(s).map((r) => r.code);
const allCodes = (xs: Session[]) => xs.flatMap(codesOf);
const byDate = (xs: Session[], date: string) => {
  const s = xs.find((x) => x.date === date);
  expect(s, `no hay sesión el ${date}`).toBeDefined();
  return s!;
};
const sportsByDate = (xs: Session[]) => xs.map((s) => [s.date, s.sportId]);
const count = (xs: Session[], sportId: string) => xs.filter((s) => s.sportId === sportId).length;
const done = (date: string, sportId: string, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId, durationMin: 40, intensity: "moderate", status: "done", ...extra,
});
const MON_TUE_WED = [D(0), D(1), D(2)];

describe("constantes de los criterios (ADR 0021 P4a)", () => {
  it("retomar parte desde 14 días sin un deporte", () => {
    expect(PLAN_V2).toMatchObject({ RESUME_AFTER_DAYS: 14 });
  });

  it("los deportes de fortalecimiento son gimnasio y peso corporal", () => {
    expect((planner as Record<string, unknown>).STRENGTH_SPORTS).toEqual(["gym", "bodyweight"]);
  });

  it("cada deporte conocido tiene su zona del cuerpo; uno desconocido no tiene", () => {
    const region = (planner as Record<string, unknown>).SPORT_REGION as Record<string, string> | undefined;
    expect(region).toEqual({
      swimming: "upper",
      running: "legs",
      hiking: "legs",
      football: "legs",
      tennis: "full",
      gym: "strength",
      bodyweight: "strength",
    });
    expect(region?.yoga).toBeUndefined();
  });
});

describe("generatePlanV2 — variedad: con 2 sesiones, 1 del foco + 1 de otro deporte", () => {
  it("con foco y k = 2, una sesión es del foco y la otra de otro deporte con razón variety (razones exactas)", () => {
    // Días: lunes y domingo. Ninguna exigente (floor(2/3) = 0).
    const { sessions } = gen({ targetDays: 2, focusSportId: "swimming" });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(6), "tennis"]]);
    expect(sessions.map(reasonsOf)).toEqual([
      [{ code: "spread" }, { code: "focus", sportId: "swimming" }, { code: "moderate" }],
      [{ code: "spread" }, { code: "variety", sportId: "tennis" }, { code: "moderate" }],
    ]);
  });

  it("con foco y k = 3 el otro deporte sigue siendo rotation (variety es solo para k = 2)", () => {
    const { sessions } = gen({ targetDays: 3, focusSportId: "swimming" });
    expect(count(sessions, "swimming")).toBe(2);
    expect(allCodes(sessions)).not.toContain("variety");
    expect(allCodes(sessions)).toContain("rotation");
  });

  it("con foco y k = 1 la única sesión es del foco", () => {
    const { sessions } = gen({ targetDays: 1, focusSportId: "tennis" });
    expect(sessions.map((s) => s.sportId)).toEqual(["tennis"]);
    expect(reasonsOf(sessions[0]!)[1]).toEqual({ code: "focus", sportId: "tennis" });
  });

  it("sin foco y k = 2 nunca dice variety: es rotation", () => {
    const { sessions } = gen({ targetDays: 2 });
    expect(sessions.map((s) => reasonsOf(s)[1])).toEqual([
      { code: "rotation", sportId: "swimming" },
      { code: "rotation", sportId: "tennis" },
    ]);
  });

  it("con un solo deporte (aunque sea el foco), las 2 sesiones son only_sport", () => {
    const { sessions } = gen({ targetDays: 2, sports: [SWIMMING], focusSportId: "swimming" });
    expect(sessions).toHaveLength(2);
    for (const s of sessions) expect(reasonsOf(s)[1]).toEqual({ code: "only_sport", sportId: "swimming" });
  });

  it("si el otro turno sale de retomar o de fuerza, conserva esa razón (no variety)", () => {
    const resume = gen({ targetDays: 2, focusSportId: "running", sports: [RUNNING, TENNIS, SWIMMING], lastDoneBySport: { swimming: ago(20) } });
    expect(reasonsOf(byDate(resume.sessions, D(6)))[1]).toEqual({ code: "resume", sportId: "swimming", days: 20 });

    const strength = gen({ targetDays: 2, focusSportId: "running", sports: [RUNNING, GYM] });
    expect(sportsByDate(strength.sessions)).toEqual([[D(0), "running"], [D(6), "gym"]]);
    expect(reasonsOf(byDate(strength.sessions, D(6)))).toEqual([{ code: "spread" }, { code: "strength", sportId: "gym" }, { code: "moderate" }]);
  });
});

describe("generatePlanV2 — retomar un deporte (≥ 14 días sin hacerlo)", () => {
  // Foco trote; los otros: tenis (preferido) y natación. Días: lunes, jueves, domingo; el turno libre es el domingo.
  const base: GenOverrides = { targetDays: 3, focusSportId: "running", sports: [RUNNING, TENNIS, SWIMMING] };

  it("natación hecha hace 20 días recibe el turno libre con razón resume y los días (razones exactas)", () => {
    const { sessions } = gen({ ...base, lastDoneBySport: { swimming: ago(20), tennis: ago(2), running: ago(1) } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(3), "running"], [D(6), "swimming"]]);
    expect(sessions.map(reasonsOf)).toEqual([
      [{ code: "spread" }, { code: "focus", sportId: "running" }, { code: "hard" }],
      [{ code: "spread" }, { code: "focus", sportId: "running" }, { code: "moderate" }],
      [{ code: "spread" }, { code: "resume", sportId: "swimming", days: 20 }, { code: "moderate" }],
    ]);
  });

  it("con 13 días no es retomar: el turno va por rotación al preferido (tenis)", () => {
    const { sessions } = gen({ ...base, lastDoneBySport: { swimming: ago(13) } });
    expect(byDate(sessions, D(6)).sportId).toBe("tennis");
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "rotation", sportId: "tennis" });
    expect(allCodes(sessions)).not.toContain("resume");
  });

  it("con exactamente 14 días sí es retomar", () => {
    const { sessions } = gen({ ...base, lastDoneBySport: { swimming: ago(14) } });
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "resume", sportId: "swimming", days: 14 });
  });

  it("un deporte sin fecha de último registro no se trata como olvidado", () => {
    const { sessions } = gen({ ...base, lastDoneBySport: { tennis: ago(3) } });
    expect(byDate(sessions, D(6)).sportId).toBe("tennis");
    expect(allCodes(sessions)).not.toContain("resume");
  });

  it("sin lastDoneBySport el reparto es el de siempre", () => {
    const { sessions } = gen(base);
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(3), "running"], [D(6), "tennis"]]);
  });

  it("los días se cuentan hasta fromDate, no hasta el lunes", () => {
    // Natación hace 12 días respecto del lunes = 14 respecto del miércoles.
    const sports = [RUNNING, SWIMMING];
    const lastDoneBySport = { swimming: ago(12) };
    const fromWed = gen({ targetDays: 1, sports, lastDoneBySport, context: { fromDate: D(2) } });
    expect(fromWed.sessions).toHaveLength(1);
    expect(fromWed.sessions[0]).toMatchObject({ date: D(2), sportId: "swimming" });
    expect(reasonsOf(fromWed.sessions[0]!)[1]).toEqual({ code: "resume", sportId: "swimming", days: 14 });

    const fromMon = gen({ targetDays: 1, sports, lastDoneBySport });
    expect(fromMon.sessions[0]).toMatchObject({ date: D(0), sportId: "running" });
    expect(allCodes(fromMon.sessions)).not.toContain("resume");
  });

  it("el foco olvidado no recibe resume: sigue siendo foco", () => {
    const { sessions } = gen({ targetDays: 3, focusSportId: "swimming", lastDoneBySport: { swimming: ago(30) } });
    expect(count(sessions, "swimming")).toBe(2);
    expect(allCodes(sessions)).not.toContain("resume");
  });

  it("sin foco, dos deportes olvidados van primero y en orden de más días a menos", () => {
    const { sessions } = gen({
      targetDays: 2,
      sports: [RUNNING, TENNIS, SWIMMING],
      lastDoneBySport: { tennis: ago(15), swimming: ago(30), running: ago(1) },
    });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(6), "tennis"]]);
    expect(sessions.map((s) => reasonsOf(s)[1])).toEqual([
      { code: "resume", sportId: "swimming", days: 30 },
      { code: "resume", sportId: "tennis", days: 15 },
    ]);
  });

  it("con los mismos días sin hacerlos, desempata tu orden de preferencia", () => {
    const { sessions } = gen({
      targetDays: 2,
      sports: [RUNNING, TENNIS, SWIMMING],
      lastDoneBySport: { tennis: ago(20), swimming: ago(20) },
    });
    expect(sportsByDate(sessions)).toEqual([[D(0), "tennis"], [D(6), "swimming"]]);
  });

  it("un deporte no se repite hasta usar todos los demás: con 2 turnos libres, retomar y luego rotación", () => {
    // k = 6 con foco: 4 del foco y 2 turnos libres; natación olvidada no puede llevarse ambos.
    const { sessions } = gen({ ...base, targetDays: 6, lastDoneBySport: { swimming: ago(20) } });
    expect(sessions).toHaveLength(6);
    expect([count(sessions, "running"), count(sessions, "swimming"), count(sessions, "tennis")]).toEqual([4, 1, 1]);
    const swim = sessions.find((s) => s.sportId === "swimming")!;
    expect(reasonsOf(swim)[1]).toEqual({ code: "resume", sportId: "swimming", days: 20 });
    const tennis = sessions.find((s) => s.sportId === "tennis")!;
    expect(reasonsOf(tennis)[1]).toEqual({ code: "rotation", sportId: "tennis" });
  });

  it("sin foco, tras usar todos los deportes vuelve a ciclar en el mismo orden", () => {
    const { sessions } = gen({ targetDays: 3, sports: [RUNNING, SWIMMING], lastDoneBySport: { swimming: ago(20) } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(3), "running"], [D(6), "swimming"]]);
    expect(reasonsOf(sessions[0]!)[1]).toEqual({ code: "resume", sportId: "swimming", days: 20 });
  });

  it("una fecha de un deporte que no es tuyo no agrega ese deporte", () => {
    const { sessions } = gen({ ...base, lastDoneBySport: { hiking: ago(60) } });
    expect(count(sessions, "hiking")).toBe(0);
    expect(allCodes(sessions)).not.toContain("resume");
  });
});

describe("generatePlanV2 — fortalecimiento 1 día por semana", () => {
  it("con gimnasio entre tus deportes y nada de fuerza en la semana, un turno libre es gimnasio con razón strength", () => {
    // Tenis va antes que gimnasio en tu preferencia: sin el criterio, el turno sería tenis.
    const { sessions } = gen({ targetDays: 3, focusSportId: "running", sports: [RUNNING, TENNIS, GYM] });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(3), "running"], [D(6), "gym"]]);
    expect(reasonsOf(byDate(sessions, D(6)))).toEqual([{ code: "spread" }, { code: "strength", sportId: "gym" }, { code: "moderate" }]);
  });

  it("es solo 1 día: con 2 turnos libres, el segundo va a otro deporte", () => {
    const { sessions } = gen({ targetDays: 6, focusSportId: "running", sports: [RUNNING, TENNIS, GYM] });
    expect([count(sessions, "running"), count(sessions, "gym"), count(sessions, "tennis")]).toEqual([4, 1, 1]);
    expect(allCodes(sessions).filter((c) => c === "strength")).toHaveLength(1);
  });

  it("elige el primer deporte de fuerza en tu orden de preferencia (peso corporal antes que gimnasio)", () => {
    const { sessions } = gen({ targetDays: 3, focusSportId: "running", sports: [RUNNING, BODYWEIGHT, GYM] });
    expect(byDate(sessions, D(6)).sportId).toBe("bodyweight");
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "strength", sportId: "bodyweight" });
    expect(count(sessions, "gym")).toBe(0);
  });

  it("sin foco, la fuerza va antes que la rotación", () => {
    const { sessions } = gen({ targetDays: 2, sports: [SWIMMING, TENNIS, GYM] });
    expect(sportsByDate(sessions)).toEqual([[D(0), "gym"], [D(6), "swimming"]]);
    expect(sessions.map((s) => reasonsOf(s)[1])).toEqual([
      { code: "strength", sportId: "gym" },
      { code: "rotation", sportId: "swimming" },
    ]);
  });

  it("no aplica si ya hay una sesión de fuerza que cuenta esta semana (hecha)", () => {
    // Lunes peso corporal hecho: cualquier deporte de fuerza cuenta. Días nuevos: martes, jueves, domingo.
    const { sessions } = gen({
      targetDays: 4,
      focusSportId: "running",
      sports: [RUNNING, TENNIS, GYM],
      existingSessions: [done(D(0), "bodyweight")],
    });
    expect(sessions.map((s) => s.date)).toEqual([D(1), D(3), D(6)]);
    expect(count(sessions, "gym")).toBe(0);
    expect(byDate(sessions, D(6)).sportId).toBe("tennis");
    expect(allCodes(sessions)).not.toContain("strength");
  });

  it("no aplica si hay una sesión de gimnasio pendiente más adelante en la semana (cuenta)", () => {
    const { sessions } = gen({
      targetDays: 4,
      focusSportId: "running",
      sports: [RUNNING, TENNIS, GYM],
      existingSessions: [{ ...done(D(4), "gym"), status: "pending" }],
    });
    expect(sessions).toHaveLength(3);
    expect(count(sessions, "gym")).toBe(0);
    expect(allCodes(sessions)).not.toContain("strength");
  });

  it("una sesión de gimnasio omitida no cuenta: sigue tocando fuerza", () => {
    const { sessions } = gen({
      targetDays: 3,
      focusSportId: "running",
      sports: [RUNNING, TENNIS, GYM],
      existingSessions: [{ ...done(D(0), "gym"), status: "skipped" }],
    });
    // Días: martes, jueves, domingo; el turno libre (domingo) es gimnasio.
    expect(sportsByDate(sessions)).toEqual([[D(1), "running"], [D(3), "running"], [D(6), "gym"]]);
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "strength", sportId: "gym" });
  });

  it("una pendiente de gimnasio de un día que ya pasó (faltaste) no cuenta: sigue tocando fuerza", () => {
    const { sessions } = gen({
      targetDays: 3,
      focusSportId: "running",
      sports: [RUNNING, TENNIS, GYM],
      existingSessions: [{ ...done(D(0), "gym"), status: "pending" }],
      context: { fromDate: D(2) },
    });
    // Días: miércoles, viernes, domingo; el turno libre (domingo) es gimnasio.
    expect(sportsByDate(sessions)).toEqual([[D(2), "running"], [D(4), "running"], [D(6), "gym"]]);
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "strength", sportId: "gym" });
  });

  it("no aplica si tu foco es de fuerza: el turno libre va por rotación", () => {
    // Trote antes que peso corporal: sin el criterio de fuerza, el turno es trote.
    const { sessions } = gen({ targetDays: 3, focusSportId: "gym", sports: [GYM, RUNNING, BODYWEIGHT] });
    expect(sportsByDate(sessions)).toEqual([[D(0), "gym"], [D(3), "gym"], [D(6), "running"]]);
    expect(allCodes(sessions)).not.toContain("strength");
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "rotation", sportId: "running" });
  });

  it("sin deportes de fuerza no hay razón strength", () => {
    const { sessions } = gen({ targetDays: 6, focusSportId: "running", sports: [RUNNING, TENNIS, SWIMMING] });
    expect(allCodes(sessions)).not.toContain("strength");
  });
});

describe("generatePlanV2 — prioridad: retomar > fuerza > rotación", () => {
  const sports = [RUNNING, GYM, SWIMMING];
  const lastDoneBySport = { swimming: ago(20) };

  it("con foco y un solo turno libre, retomar le gana a fuerza", () => {
    const { sessions } = gen({ targetDays: 3, focusSportId: "running", sports, lastDoneBySport });
    expect(byDate(sessions, D(6)).sportId).toBe("swimming");
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "resume", sportId: "swimming", days: 20 });
    expect(count(sessions, "gym")).toBe(0);
  });

  it("sin foco y 2 turnos: primero retomar, luego fuerza; la rotación (trote) queda fuera", () => {
    const { sessions } = gen({ targetDays: 2, sports, lastDoneBySport });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(6), "gym"]]);
    expect(sessions.map((s) => reasonsOf(s)[1])).toEqual([
      { code: "resume", sportId: "swimming", days: 20 },
      { code: "strength", sportId: "gym" },
    ]);
  });

  it("sin foco y 1 turno: solo retomar", () => {
    const { sessions } = gen({ targetDays: 1, sports, lastDoneBySport });
    expect(sessions.map((s) => s.sportId)).toEqual(["swimming"]);
  });

  it("sin foco y 3 turnos: retomar, fuerza y luego rotación", () => {
    const { sessions } = gen({ targetDays: 3, sports, lastDoneBySport });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(3), "gym"], [D(6), "running"]]);
    expect(reasonsOf(byDate(sessions, D(6)))[1]).toEqual({ code: "rotation", sportId: "running" });
  });

  it("un deporte de fuerza olvidado se explica como resume, no strength (y no se repite)", () => {
    const { sessions } = gen({ targetDays: 2, sports: [RUNNING, SWIMMING, GYM], lastDoneBySport: { gym: ago(25) } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "gym"], [D(6), "running"]]);
    expect(reasonsOf(sessions[0]!)[1]).toEqual({ code: "resume", sportId: "gym", days: 25 });
    expect(allCodes(sessions)).not.toContain("strength");
  });
});

describe("generatePlanV2 — zona del cuerpo en días seguidos", () => {
  it("evita piernas dos días seguidos cuando hay otra opción; las sesiones movidas dicen zone (razones exactas)", () => {
    // Lunes, martes y miércoles. Por defecto: trote, trote, natación (piernas lunes y martes).
    // Con zona: trote, natación, trote. El martes se mueve natación y el miércoles trote.
    const { sessions } = gen({ focusSportId: "running", sports: [RUNNING, SWIMMING, HIKING], context: { availableDates: MON_TUE_WED } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(1), "swimming"], [D(2), "running"]]);
    expect(sessions.map(reasonsOf)).toEqual([
      [{ code: "available" }, { code: "focus", sportId: "running" }, { code: "hard" }],
      [{ code: "available" }, { code: "rotation", sportId: "swimming" }, { code: "zone" }, { code: "recovery" }],
      [{ code: "available" }, { code: "focus", sportId: "running" }, { code: "zone" }, { code: "moderate" }],
    ]);
  });

  it("si todas las opciones cargan la misma zona (trote y trekking), no se mueve nada ni hay zone", () => {
    const { sessions } = gen({ focusSportId: "running", sports: [RUNNING, HIKING, SWIMMING], context: { availableDates: MON_TUE_WED } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(1), "running"], [D(2), "hiking"]]);
    expect(allCodes(sessions)).not.toContain("zone");
  });

  it("sin días seguidos la disposición por defecto ya es óptima: no hay zone", () => {
    const { sessions } = gen({ focusSportId: "running", sports: [RUNNING, SWIMMING] });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(3), "running"], [D(6), "swimming"]]);
    expect(allCodes(sessions)).not.toContain("zone");
  });

  it("también evita tren superior (natación) dos días seguidos", () => {
    const { sessions } = gen({ focusSportId: "swimming", sports: [SWIMMING, RUNNING], context: { availableDates: MON_TUE_WED } });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(1), "running"], [D(2), "swimming"]]);
    expect(codesOf(byDate(sessions, D(0)))).not.toContain("zone");
    expect(codesOf(byDate(sessions, D(1)))).toContain("zone");
    expect(codesOf(byDate(sessions, D(2)))).toContain("zone");
  });

  it("la zona no cambia cuántas sesiones tiene cada deporte ni que la exigente sea del foco", () => {
    const { sessions } = gen({ targetDays: 6, focusSportId: "running", sports: [RUNNING, SWIMMING, TENNIS] });
    expect([count(sessions, "running"), count(sessions, "swimming"), count(sessions, "tennis")]).toEqual([4, 1, 1]);
    for (const s of sessions) if (s.intensity === "hard") expect(s.sportId).toBe("running");
  });

  it("con 6 días, el trote nunca queda en días seguidos si se puede evitar", () => {
    // Días: lunes a viernes y domingo; 4 trotes, natación y tenis caben sin trote seguido.
    const { sessions } = gen({ targetDays: 6, focusSportId: "running", sports: [RUNNING, SWIMMING, TENNIS] });
    const runs = new Set(sessions.filter((s) => s.sportId === "running").map((s) => s.date));
    for (const d of runs) expect(runs.has(addDays(d, 1)), `trote el ${d} y el día siguiente`).toBe(false);
  });

  it("respeta el lugar: si el martes no hay piscina, no mueve natación al martes (y no hay zone)", () => {
    // Única mejora posible sería natación el martes, que no se puede: se queda la disposición por defecto.
    const { sessions } = gen({
      focusSportId: "running",
      sports: [RUNNING, SWIMMING],
      context: { availableDates: MON_TUE_WED, awayDates: [D(1)], placeBoundSports: ["swimming"] },
    });
    expect(sportsByDate(sessions)).toEqual([[D(0), "running"], [D(1), "running"], [D(2), "swimming"]]);
    expect(allCodes(sessions)).not.toContain("zone");
  });

  it("si la disposición por defecto no se puede (sin piscina el miércoles), se usa el reacomodo de siempre y no hay zone", () => {
    const { sessions } = gen({
      focusSportId: "running",
      sports: [RUNNING, SWIMMING],
      context: { availableDates: MON_TUE_WED, awayDates: [D(2)], placeBoundSports: ["swimming"] },
    });
    expect(sportsByDate(sessions)).toEqual([[D(0), "swimming"], [D(1), "running"], [D(2), "running"]]);
    expect(allCodes(sessions)).not.toContain("zone");
    expect(reasonsOf(byDate(sessions, D(2)))[1]).toEqual({ code: "place", sportId: "running" });
  });

  it("cuenta las sesiones que ya existen: tras un trote hecho el lunes, el martes no es de piernas (razones exactas)", () => {
    const { sessions } = gen({
      focusSportId: "running",
      sports: [RUNNING, SWIMMING],
      existingSessions: [done(D(0), "running")],
      context: { availableDates: [D(1), D(2)] },
    });
    // Por defecto: martes trote (foco), miércoles natación (variedad). Con el trote del lunes, se invierten.
    expect(sportsByDate(sessions)).toEqual([[D(1), "swimming"], [D(2), "running"]]);
    expect(sessions.map(reasonsOf)).toEqual([
      [{ code: "available" }, { code: "variety", sportId: "swimming" }, { code: "zone" }, { code: "moderate" }],
      [{ code: "available" }, { code: "focus", sportId: "running" }, { code: "zone" }, { code: "hard" }],
    ]);
  });

  it("si lo que existe el lunes es natación, la disposición por defecto ya es la mejor", () => {
    const { sessions } = gen({
      focusSportId: "running",
      sports: [RUNNING, SWIMMING],
      existingSessions: [done(D(0), "swimming")],
      context: { availableDates: [D(1), D(2)] },
    });
    expect(sportsByDate(sessions)).toEqual([[D(1), "running"], [D(2), "swimming"]]);
    expect(allCodes(sessions)).not.toContain("zone");
  });

  it("una sesión omitida no cuenta para la zona", () => {
    const { sessions } = gen({
      focusSportId: "running",
      sports: [RUNNING, SWIMMING],
      existingSessions: [{ ...done(D(0), "running"), status: "skipped" }],
      context: { availableDates: [D(1), D(2)] },
    });
    expect(sportsByDate(sessions)).toEqual([[D(1), "running"], [D(2), "swimming"]]);
    expect(allCodes(sessions)).not.toContain("zone");
  });

  it.each([
    ["deporte sin zona conocida (yoga)", "yoga", [YOGA, SWIMMING], "swimming"],
    ["cuerpo completo (tenis)", "tennis", [TENNIS, SWIMMING], "swimming"],
    ["fortalecimiento (gimnasio)", "gym", [GYM, RUNNING], "running"],
  ] as const)("dos días seguidos de %s no cuentan como misma zona: no se mueve nada", (_name, focus, sports, other) => {
    const { sessions } = gen({ focusSportId: focus, sports: [...sports], context: { availableDates: MON_TUE_WED } });
    expect(sportsByDate(sessions)).toEqual([[D(0), focus], [D(1), focus], [D(2), other]]);
    expect(allCodes(sessions)).not.toContain("zone");
  });
});

describe("generatePlanV2 — criterios nuevos y fútbol con plan B", () => {
  it("el fútbol nunca se 'retoma': si siempre haces el plan B su fecha no avanza y quedaría olvidado para siempre", () => {
    const { sessions } = gen({
      focusSportId: "swimming",
      sports: [SWIMMING, RUNNING, FOOTBALL],
      partnerSports: ["football"],
      lastDoneBySport: { football: ago(20) },
    });
    for (const s of sessions) expect(reasonsOf(s).map((r) => r.code)).not.toContain("resume");
  });

  it("no se retoma un deporte que ya tiene una sesión que cuenta esta semana", () => {
    const { sessions } = gen({
      focusSportId: "running",
      sports: [RUNNING, SWIMMING, TENNIS],
      lastDoneBySport: { swimming: ago(27) },
      existingSessions: [{ date: D(3), sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending" }],
    });
    // Puede volver a aparecer por la rotación normal, pero nunca como "retomar": ya está en la semana.
    for (const s of sessions) expect(reasonsOf(s).map((r) => r.code)).not.toContain("resume");
  });

  it("la zona nunca quita una exigente ni la sesión larga (caso de la revisión)", () => {
    const base = {
      focusSportId: "running",
      sports: [RUNNING, { sportId: "hiking", typicalDurationMin: 120 }, TENNIS],
      targetDays: 6,
    };
    const ctx = { noHardDates: [D(4), D(5), D(6)], recentMaxMin: { running: 50, x_running: 50 } };
    const real = gen({ ...base, context: ctx }).sessions;
    // Mismos deportes con otros nombres (sin zona): lo que el motor haría sin el paso de zona.
    const alias = gen({
      ...base,
      focusSportId: "x_running",
      sports: base.sports.map((x) => ({ ...x, sportId: `x_${x.sportId}` })),
      context: ctx,
    }).sessions;
    const hard = (xs: PlannedSession[]) => xs.filter((x) => x.intensity === "hard").length;
    const long = (xs: PlannedSession[]) => xs.some((x) => x.purpose === "long");
    expect(hard(alias)).toBe(2);
    expect(hard(real)).toBeGreaterThanOrEqual(hard(alias));
    expect(long(real)).toBe(long(alias));
  });

  it("sin plan B posible, el fútbol olvidado igual no se propone", () => {
    const { sessions } = gen({
      sports: [FOOTBALL, TENNIS],
      partnerSports: ["football", "tennis"],
      lastDoneBySport: { football: ago(30) },
    });
    expect(sessions).toHaveLength(3);
    for (const s of sessions) {
      expect(s.sportId).toBe("tennis");
      expect(reasonsOf(s)[1]).toEqual({ code: "only_sport", sportId: "tennis" });
    }
  });

  it("el fútbol movido por zona trae plan B y la razón zone va después de plan_b", () => {
    // Foco fútbol, lunes a miércoles. Por defecto: fútbol, fútbol, natación → fútbol, natación, fútbol.
    const { sessions } = gen({
      focusSportId: "football",
      sports: [FOOTBALL, SWIMMING],
      partnerSports: ["football"],
      context: { availableDates: MON_TUE_WED },
    });
    expect(sportsByDate(sessions)).toEqual([[D(0), "football"], [D(1), "swimming"], [D(2), "football"]]);
    for (const s of sessions) {
      if (s.sportId === "football") expect(s.alt).toEqual({ sportId: "swimming", durationMin: 45 });
      else expect(Object.hasOwn(s, "alt")).toBe(false);
    }
    expect(reasonsOf(byDate(sessions, D(2)))).toEqual([
      { code: "available" },
      { code: "focus", sportId: "football" },
      { code: "plan_b", sportId: "swimming" },
      { code: "zone" },
      { code: "moderate" },
    ]);
  });
});

describe("propiedad: la zona y los criterios nuevos nunca empeoran el plan", () => {
  it("300 semanas al azar: igual o más exigentes, nunca pierde la larga, y sin bloqueos ni advertencias", () => {
    let seed = 20261210;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;
    const NAMES = ["swimming", "running", "hiking", "tennis"];
    for (let n = 0; n < 300; n++) {
      const chosen = NAMES.filter(() => rnd() < 0.7);
      if (chosen.length < 2) continue;
      const sports = chosen.map((id) => ({ sportId: id, typicalDurationMin: pick([30, 45, 60, 90]) }));
      const focusSportId = rnd() < 0.8 ? pick(chosen) : null;
      const availableDates = WEEK.filter(() => rnd() < 0.75);
      const noHardDates = WEEK.filter(() => rnd() < 0.2);
      const recentMaxMin = Object.fromEntries(chosen.filter(() => rnd() < 0.6).map((id) => [id, pick([30, 50, 80])]));
      const lastDoneBySport = Object.fromEntries(chosen.filter(() => rnd() < 0.5).map((id) => [id, ago(pick([3, 10, 14, 20, 40]))]));
      const targetDays = pick([2, 3, 4, 5, 6]);
      const ctx = { weekStart: MON, fromDate: MON, availableDates, noHardDates, recentMaxMin };
      const real = generatePlanV2({ targetDays, sports, focusSportId, lastDoneBySport, context: ctx }).sessions;
      // Sin zona: los mismos deportes con nombres sin región.
      const x = (id: string) => `x_${id}`;
      const alias = generatePlanV2({
        targetDays,
        sports: sports.map((s) => ({ ...s, sportId: x(s.sportId) })),
        focusSportId: focusSportId && x(focusSportId),
        lastDoneBySport: Object.fromEntries(Object.entries(lastDoneBySport).map(([k, v]) => [x(k), v])),
        context: { ...ctx, recentMaxMin: Object.fromEntries(Object.entries(recentMaxMin).map(([k, v]) => [x(k), v])) },
      }).sessions;
      const hard = (xs: { intensity: string }[]) => xs.filter((s) => s.intensity === "hard").length;
      const long = (xs: { purpose?: string }[]) => xs.some((s) => s.purpose === "long");
      expect(hard(real), `caso ${n}`).toBeGreaterThanOrEqual(hard(alias));
      // Un partido no se alarga (ADR 0037), pero su alias sin región sí: ahí la larga no se compara.
      const fixedFocus = focusSportId !== null && planner.FIXED_DURATION_SPORTS.includes(focusSportId);
      if (long(alias) && !fixedFocus) expect(long(real), `caso ${n}`).toBe(true);
      const check = planner.validatePlanV2(real, ctx);
      expect(check.blocks, `caso ${n}`).toEqual([]);
      expect(check.warnings, `caso ${n}`).toEqual([]);
    }
  });
});
