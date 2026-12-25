import { describe, expect, it } from "vitest";
import { dayLabel, finalProposals, MAX_PROPOSALS, proposalLimiter, proposeDayContext, type CoachProposal } from "./proposals";

// Lunes 14 de diciembre de 2026: la semana va del 14 al 20.
const today = "2026-12-14";
const w = { today, current: {} };

describe("dayLabel", () => {
  it("hoy, mañana y otros días, con la fecha en palabras", () => {
    expect(dayLabel("2026-12-14", today)).toBe("Hoy, lunes 14 de diciembre");
    expect(dayLabel("2026-12-15", today)).toBe("Mañana, martes 15 de diciembre");
    expect(dayLabel("2026-12-17", today)).toBe("Jueves 17 de diciembre");
  });
});

describe("proposeDayContext", () => {
  it("arma la tarjeta de 'fuera de casa' con las instalaciones ordenadas y sin repetir", () => {
    const r = proposeDayContext({ date: "2026-12-15", choice: "away", facilities: ["pool", "court", "pool"] }, w);
    expect(r.proposal).toMatchObject({ kind: "day_context", date: "2026-12-15", choice: "away", facilities: ["court", "pool"], includePrevDay: false });
    expect((r.proposal as CoachProposal).title).toBe("Mañana, martes 15 de diciembre: Fuera de casa, hay cancha de tenis y hay piscina");
    expect((r.proposal as CoachProposal).detail).toContain("tu plan se ajusta desde hoy");
    // Al modelo se le dice que aún no está aplicado.
    expect(JSON.stringify(r.forModel)).toContain("NO está aplicado");
  });

  it("acepta hoy y el domingo; rechaza el pasado y la semana siguiente sin tarjeta", () => {
    expect(proposeDayContext({ date: today, choice: "rest" }, w).proposal).toBeDefined();
    expect(proposeDayContext({ date: "2026-12-20", choice: "heavy" }, w).proposal).toBeDefined();
    for (const date of ["2026-12-13", "2026-12-21"]) {
      const r = proposeDayContext({ date, choice: "rest" }, w);
      expect(r.proposal).toBeUndefined();
      expect(JSON.stringify(r.forModel)).toContain("desde hoy");
    }
  });

  it("rechaza fechas, ajustes e instalaciones inválidas", () => {
    expect(proposeDayContext({ date: "15-12-2026", choice: "rest" }, w).proposal).toBeUndefined();
    expect(proposeDayContext({ date: "2026-02-30", choice: "rest" }, w).proposal).toBeUndefined();
    expect(proposeDayContext({ date: "2026-12-15", choice: "vacaciones" }, w).proposal).toBeUndefined();
    expect(proposeDayContext({ date: "2026-12-15", choice: "away", facilities: ["beach"] }, w).proposal).toBeUndefined();
    expect(proposeDayContext({ date: "2026-12-15", choice: "away", facilities: "pool" }, w).proposal).toBeUndefined();
    expect(proposeDayContext({ date: "2026-12-15", choice: "light", includePrevDay: "sí" }, w).proposal).toBeUndefined();
  });

  it("las instalaciones solo cuentan con 'fuera de casa'", () => {
    expect(proposeDayContext({ date: "2026-12-15", choice: "heavy", facilities: ["pool"] }, w).proposal).toMatchObject({ facilities: [] });
  });

  it("si pidió la víspera y no aplica, se le avisa al modelo (la tarjeta es solo de ese día)", () => {
    const r = proposeDayContext({ date: "2026-12-18", choice: "heavy", includePrevDay: true }, w);
    expect(r.proposal).toMatchObject({ includePrevDay: false });
    expect(JSON.stringify(r.forModel)).toContain("SOLO para el viernes 18 de diciembre");
    // Víspera ya pasada: "carga normal" hoy con víspera también avisa.
    expect(JSON.stringify(proposeDayContext({ date: today, choice: "light", includePrevDay: true }, w).forModel)).toContain("SOLO para hoy");
    expect(JSON.stringify(proposeDayContext({ date: "2026-12-17", choice: "light", includePrevDay: true }, w).forModel)).not.toContain("nota");
  });

  it("la víspera solo con 'carga normal' y si no es un día pasado", () => {
    const thu = proposeDayContext({ date: "2026-12-17", choice: "light", includePrevDay: true }, w);
    expect(thu.proposal).toMatchObject({ includePrevDay: true });
    expect((thu.proposal as CoachProposal).detail).toContain("También el miércoles 16 de diciembre (la víspera).");
    // Para hoy, la víspera ya pasó.
    expect(proposeDayContext({ date: today, choice: "light", includePrevDay: true }, w).proposal).toMatchObject({ includePrevDay: false });
    expect(proposeDayContext({ date: "2026-12-17", choice: "heavy", includePrevDay: true }, w).proposal).toMatchObject({ includePrevDay: false });
  });

  it("dice qué reemplaza y no propone lo mismo que ya está", () => {
    const current = { "2026-12-16": { date: "2026-12-16", choice: "heavy" as const, facilities: [], includePrevDay: false } };
    const r = proposeDayContext({ date: "2026-12-16", choice: "rest" }, { today, current });
    expect((r.proposal as CoachProposal).detail).toContain("Reemplaza: Día pesado.");
    expect(proposeDayContext({ date: "2026-12-16", choice: "heavy" }, { today, current }).proposal).toBeUndefined();
  });

  it("'fuera de casa' con otras instalaciones sí es un cambio", () => {
    const current = { "2026-12-16": { date: "2026-12-16", choice: "away" as const, facilities: ["pool" as const], includePrevDay: false } };
    expect(proposeDayContext({ date: "2026-12-16", choice: "away", facilities: ["pool"] }, { today, current }).proposal).toBeUndefined();
    expect(proposeDayContext({ date: "2026-12-16", choice: "away", facilities: ["gym"] }, { today, current }).proposal).toBeDefined();
  });

  it("quitar un ajuste: solo si hay uno", () => {
    const current = { "2026-12-16": { date: "2026-12-16", choice: "rest" as const, facilities: [], includePrevDay: false } };
    const r = proposeDayContext({ date: "2026-12-16", choice: "none" }, { today, current });
    expect((r.proposal as CoachProposal).title).toBe("Miércoles 16 de diciembre: Quitar el ajuste");
    expect(proposeDayContext({ date: "2026-12-17", choice: "none" }, { today, current }).proposal).toBeUndefined();
  });
});

describe("bordes de la semana", () => {
  it("el domingo, mañana ya es otra semana", () => {
    const sun = { today: "2026-12-20", current: {} };
    expect(proposeDayContext({ date: "2026-12-20", choice: "rest" }, sun).proposal).toBeDefined();
    expect(proposeDayContext({ date: "2026-12-21", choice: "rest" }, sun).proposal).toBeUndefined();
  });
  it("una semana que cruza el año", () => {
    const wed = { today: "2026-12-30", current: {} };
    expect(proposeDayContext({ date: "2027-01-03", choice: "rest" }, wed).proposal).toBeDefined();
    expect(proposeDayContext({ date: "2027-01-04", choice: "rest" }, wed).proposal).toBeUndefined();
  });
  it("víspera que es hoy: 'También hoy'", () => {
    const r = proposeDayContext({ date: "2026-12-15", choice: "light", includePrevDay: true }, w);
    expect((r.proposal as CoachProposal).detail).toContain("También hoy (la víspera).");
  });
  it("'carga normal' de hoy con la víspera ya pasada: pedir lo mismo no es un cambio", () => {
    const current = { [today]: { date: today, choice: "light" as const, facilities: [], includePrevDay: true } };
    expect(proposeDayContext({ date: today, choice: "light", includePrevDay: true }, { today, current }).proposal).toBeUndefined();
    expect(proposeDayContext({ date: today, choice: "light" }, { today, current }).proposal).toBeUndefined();
  });
});

describe("día afectado como víspera de otro", () => {
  const derivedFrom = { "2026-12-16": "2026-12-17" };
  it("quitarlo o pedir 'carga normal' ahí: error que explica que se cambia desde el día de origen (y que pregunte)", () => {
    for (const choice of ["none", "light"]) {
      const r = proposeDayContext({ date: "2026-12-16", choice }, { today, current: {}, derivedFrom });
      expect(r.proposal).toBeUndefined();
      expect(JSON.stringify(r.forModel)).toContain("jueves 17 de diciembre");
      expect(JSON.stringify(r.forModel)).toContain("pregunta");
    }
  });
  it("'día pesado' sí reemplaza la carga de la víspera", () => {
    const r = proposeDayContext({ date: "2026-12-16", choice: "heavy" }, { today, current: {}, derivedFrom });
    expect((r.proposal as CoachProposal).detail).toContain("Reemplaza: Carga normal (víspera de jueves 17 de diciembre).");
  });
  it("fuera de casa, en casa o no puedo entrenar se suman: la carga normal se mantiene", () => {
    for (const choice of ["away", "home", "rest"]) {
      const d = (proposeDayContext({ date: "2026-12-16", choice }, { today, current: {}, derivedFrom }).proposal as CoachProposal).detail;
      expect(d).toContain("Se mantiene la Carga normal por la víspera de jueves 17 de diciembre.");
      expect(d).not.toContain("Reemplaza");
    }
  });
});

describe("proposalLimiter", () => {
  const prop = (date: string) => proposeDayContext({ date, choice: "rest" }, w);
  it("hasta MAX_PROPOSALS días; repetir un día avisa que reemplaza; desde la cuarta, error sin tarjeta", () => {
    const limit = proposalLimiter();
    expect(limit(prop("2026-12-15")).proposal).toBeDefined();
    const again = limit(prop("2026-12-15"));
    expect(again.proposal).toBeDefined();
    expect(JSON.stringify(again.forModel)).toContain("Reemplaza tu propuesta anterior");
    expect(limit(prop("2026-12-16")).proposal).toBeDefined();
    expect(limit(prop("2026-12-17")).proposal).toBeDefined();
    const fourth = limit(prop("2026-12-18"));
    expect(fourth.proposal).toBeUndefined();
    expect(JSON.stringify(fourth.forModel)).toContain(`Ya hay ${MAX_PROPOSALS} propuestas`);
  });
  it("los errores pasan tal cual y no cuentan", () => {
    const limit = proposalLimiter();
    expect(limit(proposeDayContext({ date: "2026-12-13", choice: "rest" }, w)).proposal).toBeUndefined();
    expect(limit(prop("2026-12-15")).proposal).toBeDefined();
  });
});

describe("proposalKey", () => {
  it("un ajuste y un registro del mismo día no se pisan", async () => {
    const { proposalKey } = await import("./proposals");
    const day = { kind: "day_context", date: "2026-12-15" } as unknown as CoachProposal;
    const log = { kind: "log_session", date: "2026-12-15", sessionId: "x" } as unknown as CoachProposal;
    expect(proposalKey(day)).not.toBe(proposalKey(log));
    expect(finalProposals([day, log])).toHaveLength(2);
  });
});

describe("proposalLimiter con cambios al plan", () => {
  const plan = (date: string) => ({ forModel: {}, proposal: { kind: "plan_change", date, planId: "p", req: {}, title: "t", detail: "d" } });
  it("un solo cambio al plan por respuesta (el segundo reemplaza al primero)", () => {
    const limit = proposalLimiter();
    expect(limit(plan("2026-12-18")).proposal).toBeDefined();
    const again = limit(plan("2026-12-19"));
    expect(again.proposal).toBeDefined();
    expect(JSON.stringify(again.forModel)).toContain("Reemplaza");
    expect(finalProposals([plan("2026-12-18").proposal, plan("2026-12-19").proposal])).toHaveLength(1);
  });
  it("un cambio al plan va solo: ni con ajustes de día ni con registros (en ningún orden)", () => {
    const limit = proposalLimiter();
    expect(limit(proposeDayContext({ date: "2026-12-15", choice: "rest" }, w)).proposal).toBeDefined();
    const r = limit(plan("2026-12-18"));
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("plan viejo");
    const other = proposalLimiter();
    expect(other(plan("2026-12-18")).proposal).toBeDefined();
    expect(other(proposeDayContext({ date: "2026-12-15", choice: "rest" }, w)).proposal).toBeUndefined();
    const log = { forModel: {}, proposal: { kind: "log_session", date: "2026-12-14", sessionId: "s" } };
    expect(other(log).proposal).toBeUndefined();
    const third = proposalLimiter();
    expect(third(log).proposal).toBeDefined();
    expect(third(plan("2026-12-18")).proposal).toBeUndefined();
    // Ajustes de día y registros sí conviven.
    expect(third(proposeDayContext({ date: "2026-12-15", choice: "rest" }, w)).proposal).toBeDefined();
  });
});

describe("finalProposals", () => {
  const p = (date: string, choice: string) => ({ kind: "day_context", date, choice }) as unknown as CoachProposal;
  it("una por día (gana la última) y como máximo MAX_PROPOSALS", () => {
    expect(finalProposals([p("2026-12-15", "rest"), p("2026-12-15", "heavy")])).toEqual([p("2026-12-15", "heavy")]);
    const many = ["15", "16", "17", "18", "19"].map((d) => p(`2026-12-${d}`, "rest"));
    expect(finalProposals(many)).toHaveLength(MAX_PROPOSALS);
    expect(finalProposals(many).at(-1)!.date).toBe("2026-12-19");
  });
});

describe("proposalLimiter con registros fuera del plan", () => {
  const extra = (sportId: string) => ({ forModel: {}, proposal: { kind: "log_extra", date: "2026-12-15", req: { session: { sportId } } } });
  it("van solos: otro distinto no reemplaza al primero ni se junta con uno del plan", () => {
    const limit = proposalLimiter();
    expect(limit(extra("tennis")).proposal).toBeDefined();
    expect(limit(extra("running")).proposal).toBeUndefined();
    expect(limit({ forModel: {}, proposal: { kind: "log_session", date: "2026-12-14", sessionId: "s" } }).proposal).toBeUndefined();
    expect(limit(extra("tennis")).proposal).toBeDefined();
  });
});
