import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { applyPlanEdit } from "./edit";
import type { PlanEdit } from "./edit";
import { generatePlanV2, PLAN_B_SPORTS, planBFor } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { PlannedSession, SportId } from "./types";

// Fútbol con plan B (ADR 0021 P3). El fútbol depende de otros (equipo, cancha): el motor solo lo pone un día en que
// también puedas hacer otro deporte que no necesite compañero, y ese deporte queda como plan B (`alt`).
// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);

// Hasta que exista el contrato en types.ts/planner.ts, se tipa aquí lo que se espera.
type Alt = { sportId: SportId; durationMin: number };
type Session = PlannedSession & { alt?: Alt };
type Reason = { code: string; [k: string]: unknown };

const context = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON,
  fromDate: MON,
  availableDates: WEEK,
  ...extra,
});

const FOOTBALL = { sportId: "football", typicalDurationMin: 90 };
const RUNNING = { sportId: "running", typicalDurationMin: 40 };
const TENNIS = { sportId: "tennis", typicalDurationMin: 60 };
const SWIMMING = { sportId: "swimming", typicalDurationMin: 45 };
const PARTNERS: SportId[] = ["tennis", "football"];

type GenOverrides = Partial<Omit<GeneratePlanV2Input, "context">> & {
  context?: Partial<PlanContextV2>;
  partnerSports?: SportId[];
};
const gen = (o: GenOverrides = {}) => {
  const r = generatePlanV2({ targetDays: 3, sports: [FOOTBALL, RUNNING], ...o, context: context(o.context) } as GeneratePlanV2Input);
  return { ...r, sessions: r.sessions as Session[] };
};

const reasonsOf = (s: Session): Reason[] => {
  expect(s.reasons, `la sesión del ${s.date} no trae razones`).toBeDefined();
  return s.reasons as unknown as Reason[];
};
const byDate = (xs: Session[], date: string) => {
  const s = xs.find((x) => x.date === date);
  expect(s, `no hay sesión el ${date}`).toBeDefined();
  return s!;
};
const football = (xs: Session[]) => xs.filter((s) => s.sportId === "football");

/** Toda sesión de fútbol trae plan B; ninguna otra lo trae. */
function expectAltOnlyOnFootball(xs: Session[]) {
  for (const s of xs) {
    if (s.sportId === "football") expect(s.alt, `el fútbol del ${s.date} no trae plan B`).toBeDefined();
    else expect(Object.hasOwn(s, "alt"), `la sesión de ${s.sportId} del ${s.date} no debería traer plan B`).toBe(false);
  }
}

describe("PLAN_B_SPORTS", () => {
  it("solo el fútbol necesita plan B", () => {
    expect(PLAN_B_SPORTS).toEqual(["football"]);
  });
});

describe("generatePlanV2 — fútbol con plan B (ADR 0021 P3)", () => {
  describe("fútbol + trote, sin foco", () => {
    // Días: lunes, jueves, domingo. Rotación: fútbol, trote, fútbol. Lunes exigente.
    const { sessions, shortBy } = gen();

    it("arma la semana normal con fútbol incluido", () => {
      expect(shortBy).toBe(0);
      expect(sessions.map((s) => [s.date, s.sportId])).toEqual([
        [D(0), "football"],
        [D(3), "running"],
        [D(6), "football"],
      ]);
    });

    it("cada sesión de fútbol trae trote como plan B con su duración típica", () => {
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
    });

    it("el plan B no cambia la duración del fútbol", () => {
      for (const s of football(sessions)) expect(s.durationMin).toBe(90);
    });

    it("la sesión de trote no trae plan B", () => {
      expectAltOnlyOnFootball(sessions);
    });

    it("las razones del fútbol: día, deporte, plan B, intensidad (orden exacto)", () => {
      expect(reasonsOf(byDate(sessions, D(0)))).toEqual([
        { code: "spread" },
        { code: "rotation", sportId: "football" },
        { code: "plan_b", sportId: "running" },
        { code: "hard" },
      ]);
      expect(reasonsOf(byDate(sessions, D(6)))).toEqual([
        { code: "spread" },
        { code: "rotation", sportId: "football" },
        { code: "plan_b", sportId: "running" },
        { code: "moderate" },
      ]);
    });

    it("las sesiones que no son de fútbol no traen razón plan_b", () => {
      expect(reasonsOf(byDate(sessions, D(3)))).toEqual([
        { code: "spread" },
        { code: "rotation", sportId: "running" },
        { code: "moderate" },
      ]);
    });
  });

  describe("deportes con compañero (partnerSports)", () => {
    it("fútbol + tenis + natación con tenis y fútbol con compañero: el plan B es natación, nunca tenis", () => {
      const { sessions } = gen({ sports: [FOOTBALL, TENNIS, SWIMMING], partnerSports: PARTNERS, targetDays: 5 });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) {
        expect(s.alt).toEqual({ sportId: "swimming", durationMin: 45 });
        expect(reasonsOf(s)).toContainEqual({ code: "plan_b", sportId: "swimming" });
      }
      expectAltOnlyOnFootball(sessions);
    });

    it("tenis primero en la preferencia tampoco lo hace plan B si necesita compañero", () => {
      const { sessions } = gen({ sports: [TENNIS, FOOTBALL, SWIMMING], partnerSports: PARTNERS, targetDays: 5 });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt?.sportId).toBe("swimming");
    });

    it("sin partnerSports, el tenis sí puede ser plan B", () => {
      const { sessions } = gen({ sports: [FOOTBALL, TENNIS, SWIMMING] });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "tennis", durationMin: 60 });
    });
  });

  describe("orden de preferencia", () => {
    it("el plan B es el primer deporte posible en tu orden de preferencia (natación antes que trote)", () => {
      const { sessions } = gen({ sports: [FOOTBALL, SWIMMING, RUNNING] });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "swimming", durationMin: 45 });
    });

    it("con el orden inverso, el plan B es trote", () => {
      const { sessions } = gen({ sports: [FOOTBALL, RUNNING, SWIMMING] });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
    });

    it("los deportes inválidos o repetidos no cuentan como plan B", () => {
      const sports = [
        FOOTBALL,
        { sportId: "running", typicalDurationMin: 0 },
        { sportId: "", typicalDurationMin: 30 },
        SWIMMING,
        { sportId: "swimming", typicalDurationMin: 20 },
        RUNNING,
      ];
      const { sessions } = gen({ sports });
      expect(football(sessions).length).toBeGreaterThan(0);
      // Natación con su primera duración (45), no la repetida (20).
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "swimming", durationMin: 45 });
    });

    it("el fútbol nunca es su propio plan B", () => {
      const { sessions } = gen({ sports: [FOOTBALL, RUNNING], targetDays: 5 });
      for (const s of football(sessions)) expect(s.alt?.sportId).not.toBe("football");
    });
  });

  describe("fuera de casa", () => {
    // Fútbol, natación (necesita piscina), trote. Sin foco: lunes fútbol, jueves natación, domingo trote.
    const SPORTS = [FOOTBALL, SWIMMING, RUNNING];

    it("si el lunes estás fuera y no hay piscina, el plan B de ese día es el siguiente posible (trote)", () => {
      const { sessions } = gen({ sports: SPORTS, context: { awayDates: [D(0)], placeBoundSports: ["swimming"] } });
      const mon = byDate(sessions, D(0));
      expect(mon.sportId).toBe("football");
      expect(mon.alt).toEqual({ sportId: "running", durationMin: 40 });
      expect(reasonsOf(mon)[2]).toEqual({ code: "plan_b", sportId: "running" });
    });

    it("si el hotel tiene piscina (awayAllowedSports), el plan B sigue siendo natación", () => {
      const { sessions } = gen({
        sports: SPORTS,
        context: { awayDates: [D(0)], placeBoundSports: ["swimming"], awayAllowedSports: { [D(0)]: ["swimming"] } },
      });
      const mon = byDate(sessions, D(0));
      expect(mon.sportId).toBe("football");
      expect(mon.alt).toEqual({ sportId: "swimming", durationMin: 45 });
    });

    it("el plan B se decide día a día: otro fútbol en casa vuelve a tener natación", () => {
      // 6 días: fútbol el lunes y el jueves; el lunes fuera sin piscina.
      const { sessions } = gen({
        sports: SPORTS,
        targetDays: 6,
        context: { awayDates: [D(0)], placeBoundSports: ["swimming"] },
      });
      for (const s of football(sessions)) {
        expect(s.alt?.sportId).toBe(s.date === D(0) ? "running" : "swimming");
      }
      expect(football(sessions).some((s) => s.date !== D(0))).toBe(true);
    });

    it("si ese día ningún plan B es posible, no se pone fútbol ese día", () => {
      // Solo fútbol y natación; el lunes fuera sin piscina: el lunes no hay plan B, así que no se usa.
      const { sessions, shortBy } = gen({
        sports: [FOOTBALL, SWIMMING],
        targetDays: 2,
        context: { availableDates: [D(0), D(3)], awayDates: [D(0)], placeBoundSports: ["swimming"] },
      });
      expect(sessions.map((s) => s.date)).toEqual([D(3)]);
      expect(shortBy).toBe(1);
      const thu = sessions[0]!;
      expect(thu.sportId).toBe("football");
      expect(thu.alt).toEqual({ sportId: "swimming", durationMin: 45 });
    });

    it("con toda la semana disponible, el día sin plan B se salta y se usan otros días", () => {
      const { sessions, shortBy } = gen({
        sports: [FOOTBALL, SWIMMING],
        targetDays: 2,
        context: { awayDates: [D(0)], placeBoundSports: ["swimming"] },
      });
      expect(shortBy).toBe(0);
      expect(sessions).toHaveLength(2);
      expect(sessions.some((s) => s.date === D(0))).toBe(false);
      expectAltOnlyOnFootball(sessions);
    });
  });

  describe("sin plan B posible", () => {
    it("solo fútbol: no hay sesiones y falta toda la meta", () => {
      const { sessions, shortBy } = gen({ sports: [FOOTBALL], targetDays: 3 });
      expect(sessions).toEqual([]);
      expect(shortBy).toBe(3);
    });

    it("solo fútbol y además es tu foco: tampoco hay sesiones", () => {
      const { sessions, shortBy } = gen({ sports: [FOOTBALL], focusSportId: "football", targetDays: 2 });
      expect(sessions).toEqual([]);
      expect(shortBy).toBe(2);
    });

    it("fútbol + tenis con compañero: nunca se pone fútbol, todo es tenis", () => {
      const { sessions, shortBy } = gen({ sports: [FOOTBALL, TENNIS], partnerSports: PARTNERS });
      expect(shortBy).toBe(0);
      expect(sessions).toHaveLength(3);
      for (const s of sessions) {
        expect(s.sportId).toBe("tennis");
        expect(Object.hasOwn(s, "alt")).toBe(false);
      }
    });

    it("fútbol + tenis con compañero: el tenis queda como único deporte (only_sport)", () => {
      const { sessions } = gen({ sports: [FOOTBALL, TENNIS], partnerSports: PARTNERS });
      for (const s of sessions) expect(reasonsOf(s)[1]).toEqual({ code: "only_sport", sportId: "tennis" });
    });

    it("fútbol como foco sin plan B: no hay fútbol y no se trata como foco", () => {
      const { sessions } = gen({ sports: [FOOTBALL, TENNIS], partnerSports: PARTNERS, focusSportId: "football" });
      expect(sessions).toHaveLength(3);
      for (const s of sessions) {
        expect(s.sportId).toBe("tennis");
        expect(reasonsOf(s).map((r) => r.code)).not.toContain("focus");
      }
    });

    it("fútbol sin plan B con otros deportes: el fútbol no entra en la rotación", () => {
      // Tenis con compañero; natación solo posible en casa, y estás fuera toda la semana.
      const { sessions } = gen({
        sports: [FOOTBALL, SWIMMING, TENNIS],
        partnerSports: PARTNERS,
        context: { awayDates: WEEK, placeBoundSports: ["swimming"] },
      });
      expect(sessions.length).toBeGreaterThan(0);
      expect(football(sessions)).toEqual([]);
    });
  });

  describe("fútbol como foco", () => {
    // Lunes, martes y jueves: foco, foco, otro. Lunes exigente, martes recuperación.
    const { sessions } = gen({ focusSportId: "football", context: { availableDates: [D(0), D(1), D(3)] } });

    it("el foco recibe su parte de la semana y puede ser exigente; trae plan B", () => {
      const mon = byDate(sessions, D(0));
      expect(mon).toMatchObject({ sportId: "football", intensity: "hard", purpose: "quality", durationMin: 90 });
      expect(mon.alt).toEqual({ sportId: "running", durationMin: 40 });
      expect(reasonsOf(mon)).toEqual([
        { code: "available" },
        { code: "focus", sportId: "football" },
        { code: "plan_b", sportId: "running" },
        { code: "hard" },
      ]);
    });

    it("la recuperación del foco también trae plan B", () => {
      const tue = byDate(sessions, D(1));
      expect(tue).toMatchObject({ sportId: "football", intensity: "easy", purpose: "recovery" });
      expect(tue.alt).toEqual({ sportId: "running", durationMin: 40 });
      expect(reasonsOf(tue)).toEqual([
        { code: "available" },
        { code: "focus", sportId: "football" },
        { code: "plan_b", sportId: "running" },
        { code: "recovery" },
      ]);
    });

    it("la sesión de rotación (trote) no trae plan B", () => {
      const thu = byDate(sessions, D(3));
      expect(thu.sportId).toBe("running");
      expect(Object.hasOwn(thu, "alt")).toBe(false);
      expect(reasonsOf(thu)).toEqual([{ code: "spread" }, { code: "rotation", sportId: "running" }, { code: "moderate" }]);
    });

    it("el fútbol nunca se alarga, ni su plan B (ADR 0037)", () => {
      // Típica 60, máxima reciente 100: en un deporte que se alarga, el domingo sería la larga (75). Días: L, M, J, D.
      const { sessions: s4 } = gen({
        sports: [{ sportId: "football", typicalDurationMin: 60 }, RUNNING],
        focusSportId: "football",
        targetDays: 4,
        context: { recentMaxMin: { football: 100 } },
      });
      for (const s of football(s4)) {
        expect(s.durationMin).toBe(60);
        expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
      }
      const sun = byDate(s4, D(6));
      expect(sun).toMatchObject({ sportId: "football", purpose: "base", durationMin: 60 });
      expect(sun.alt).toEqual({ sportId: "running", durationMin: 40 });
      expect(reasonsOf(sun)).toEqual([
        { code: "spread" },
        { code: "focus", sportId: "football" },
        { code: "plan_b", sportId: "running" },
        { code: "moderate" },
      ]);
    });

    it("aunque el plan B sea tu deporte con historial, su duración nunca es 'larga' (+25%)", () => {
      const { sessions: s4 } = gen({
        sports: [{ sportId: "football", typicalDurationMin: 60 }, RUNNING],
        focusSportId: "football",
        targetDays: 4,
        context: { recentMaxMin: { football: 100, running: 100 } },
      });
      for (const s of football(s4)) expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
    });
  });

  describe("duración del plan B", () => {
    it("se acota por tu máxima reciente del deporte del plan B (+10%, a múltiplo de 5 hacia abajo)", () => {
      // Trote típico 40, máxima reciente 30 → tope 33, redondeado a 30 (ADR 0026).
      const { sessions } = gen({ context: { recentMaxMin: { running: 30 } } });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 30 });
    });

    it("una típica bajo el tope se respeta aunque no sea múltiplo de 5", () => {
      // Trote típico 42, máxima reciente 40 → tope 44: sigue en 42.
      const { sessions } = gen({
        sports: [FOOTBALL, { sportId: "running", typicalDurationMin: 42 }],
        context: { recentMaxMin: { running: 40 } },
      });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 42 });
    });

    it("con un tope menor a 5 usa el tope, nunca 0", () => {
      const { sessions } = gen({ context: { recentMaxMin: { running: 3 } } });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 3 });
    });

    it("el tope reciente del fútbol no afecta al plan B", () => {
      const { sessions } = gen({ context: { recentMaxMin: { football: 30 } } });
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
    });

    it("un tope reciente mayor que la típica no alarga el plan B", () => {
      const { sessions } = gen({ context: { recentMaxMin: { running: 100 } } });
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
    });

    it("respeta el tope global por día, como la duración base del motor", () => {
      const { sessions } = gen({ sports: [FOOTBALL, { sportId: "running", typicalDurationMin: 400 }] });
      expect(football(sessions).length).toBeGreaterThan(0);
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 180 });
    });

    it("con tope global y tope reciente, gana el menor", () => {
      const { sessions } = gen({
        sports: [FOOTBALL, { sportId: "running", typicalDurationMin: 400 }],
        context: { recentMaxMin: { running: 100 } },
      });
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 110 });
    });

    it("usa la típica normalizada (redondeada)", () => {
      const { sessions } = gen({ sports: [FOOTBALL, { sportId: "running", typicalDurationMin: 39.6 }] });
      for (const s of football(sessions)) expect(s.alt).toEqual({ sportId: "running", durationMin: 40 });
    });
  });
});

describe("applyPlanEdit — plan B del fútbol (ADR 0021 P3)", () => {
  const ctx = { weekStart: MON, today: MON };
  // Lunes fútbol (exigente), jueves trote, domingo fútbol.
  const plan = () => gen().sessions;
  const ok = (r: ReturnType<typeof applyPlanEdit>) => {
    if (!r.ok) throw new Error(`se esperaba ok, llegó ${r.error}`);
    return { ...r, sessions: r.sessions as Session[] };
  };
  const ALT = { sportId: "running", durationMin: 40 };

  it("el plan del que parten estos casos tiene fútbol con plan B el lunes", () => {
    const s = plan();
    expect(s[0]).toMatchObject({ date: D(0), sportId: "football" });
    expect(s[0]!.alt).toEqual(ALT);
  });

  it("cambiar la duración la vuelve tuya pero conserva el plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 0, changes: { durationMin: 60 } }, ctx));
    const edited = r.sessions[0]!;
    expect(edited.editedByUser).toBe(true);
    expect(edited.alt).toEqual(ALT);
    expect(Object.hasOwn(edited, "reasons")).toBe(false);
    expect(Object.hasOwn(edited, "purpose")).toBe(false);
  });

  it("cambiar la intensidad conserva el plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 0, changes: { intensity: "moderate" } }, ctx));
    expect(r.sessions[0]).toEqual({
      date: D(0), sportId: "football", durationMin: 90, intensity: "moderate", status: "pending", editedByUser: true, alt: ALT,
    });
  });

  it("cambiar la fecha conserva el plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 0, changes: { date: D(1) } }, ctx));
    expect(r.sessions[0]).toMatchObject({ date: D(1), sportId: "football", editedByUser: true });
    expect(r.sessions[0]!.alt).toEqual(ALT);
  });

  it("cambiar el deporte quita el plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 0, changes: { sportId: "running" } }, ctx));
    const edited = r.sessions[0]!;
    expect(edited).toMatchObject({ sportId: "running", editedByUser: true });
    expect(Object.hasOwn(edited, "alt")).toBe(false);
  });

  it("cambiar el deporte junto con la duración también quita el plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 0, changes: { sportId: "tennis", durationMin: 60 } }, ctx));
    expect(Object.hasOwn(r.sessions[0]!, "alt")).toBe(false);
  });

  it("pasar una sesión de trote a fútbol no le crea plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 1, changes: { sportId: "football" } }, ctx));
    expect(r.sessions[1]).toMatchObject({ sportId: "football", editedByUser: true });
    expect(Object.hasOwn(r.sessions[1]!, "alt")).toBe(false);
  });

  it("'cambiar' el deporte al mismo fútbol junto con la duración no quita el plan B", () => {
    const r = ok(applyPlanEdit(plan(), { kind: "update", index: 0, changes: { sportId: "football", durationMin: 70 } }, ctx));
    expect(r.sessions[0]!.alt).toEqual(ALT);
  });

  it("cambiar solo el estado no la vuelve tuya: conserva plan B, razones y purpose", () => {
    const sessions = plan();
    const r = ok(applyPlanEdit(sessions, { kind: "update", index: 0, changes: { status: "done" } }, { weekStart: MON, today: D(1) }));
    const s = r.sessions[0]!;
    expect(s.editedByUser).toBeUndefined();
    expect(s.alt).toEqual(ALT);
    expect(s.reasons).toEqual(sessions[0]!.reasons);
    expect(s.purpose).toBe(sessions[0]!.purpose);
  });

  it("no se puede inyectar un plan B al editar", () => {
    const junk = { kind: "update", index: 1, changes: { durationMin: 30, alt: { sportId: "swimming", durationMin: 30 } } } as unknown as PlanEdit;
    const r = ok(applyPlanEdit(plan(), junk, ctx));
    expect(Object.hasOwn(r.sessions[1]!, "alt")).toBe(false);
  });

  it("agregar una sesión nunca crea plan B, aunque venga uno", () => {
    const junk = {
      kind: "add",
      session: { date: D(4), sportId: "football", durationMin: 90, intensity: "moderate", alt: { sportId: "running", durationMin: 40 } },
    } as unknown as PlanEdit;
    const r = ok(applyPlanEdit(plan(), junk, ctx));
    const added = r.sessions.at(-1)!;
    expect(added).toMatchObject({ date: D(4), sportId: "football", editedByUser: true });
    expect(Object.hasOwn(added, "alt")).toBe(false);
  });

  it("no modifica la entrada: la sesión original sigue con su plan B", () => {
    const sessions = plan();
    applyPlanEdit(sessions, { kind: "update", index: 0, changes: { sportId: "running" } }, ctx);
    expect(sessions[0]!.alt).toEqual(ALT);
    expect(sessions[0]!.sportId).toBe("football");
  });
});

describe("plan B — razones honestas cuando el fútbol no tiene plan B ese día", () => {
  it("con cancha disponible pero sin piscina para el plan B, el día no dice 'place' sino 'no_plan_b'", () => {
    const r = generatePlanV2({
      targetDays: 3,
      sports: [
        { sportId: "football", typicalDurationMin: 90 },
        { sportId: "swimming", typicalDurationMin: 45 },
        { sportId: "tennis", typicalDurationMin: 60 },
      ],
      partnerSports: ["tennis", "football"],
      context: {
        weekStart: "2026-12-07",
        fromDate: "2026-12-07",
        availableDates: ["2026-12-07", "2026-12-09", "2026-12-11"],
        awayDates: ["2026-12-07", "2026-12-09", "2026-12-11"],
        placeBoundSports: ["swimming", "football", "tennis"],
        awayAllowedSports: { "2026-12-07": ["football", "tennis"], "2026-12-09": ["football", "tennis"], "2026-12-11": ["football", "tennis"] },
      },
    });
    // Rotación prevista: fútbol, natación, tenis. Fútbol sin plan B (no hay piscina) → no_plan_b;
    // natación sin piscina → place (cierto); tenis se podía → rotation.
    expect(r.sessions.map((s) => s.sportId)).toEqual(["tennis", "tennis", "tennis"]);
    expect(r.sessions.map((s) => s.reasons![1]!.code)).toEqual(["no_plan_b", "place", "rotation"]);
  });
});

describe("planBFor (recalcular al mover una sesión)", () => {
  const input = {
    sports: [
      { sportId: "football", typicalDurationMin: 90 },
      { sportId: "swimming", typicalDurationMin: 45 },
      { sportId: "running", typicalDurationMin: 40 },
    ],
    partnerSports: ["football"],
    context: { awayDates: ["2026-12-09"], placeBoundSports: ["swimming"], recentMaxMin: { running: 30 } },
  };
  it("el plan B depende del día; no aplica a otros deportes", () => {
    expect(planBFor("football", "2026-12-08", input)).toEqual({ sportId: "swimming", durationMin: 45 });
    expect(planBFor("football", "2026-12-09", input)).toEqual({ sportId: "running", durationMin: 30 });
    expect(planBFor("running", "2026-12-08", input)).toBeNull();
  });
  it("respeta la típica bajo el tope aunque no sea múltiplo de 5 (ADR 0026)", () => {
    const sports = [{ sportId: "football", typicalDurationMin: 90 }, { sportId: "running", typicalDurationMin: 42 }];
    const context = { ...input.context, recentMaxMin: { running: 40 } };
    expect(planBFor("football", "2026-12-08", { ...input, sports, context })).toEqual({ sportId: "running", durationMin: 42 });
  });
  it("sin candidato posible: null", () => {
    expect(planBFor("football", "2026-12-08", { ...input, sports: [{ sportId: "football", typicalDurationMin: 90 }] })).toBeNull();
  });
});
