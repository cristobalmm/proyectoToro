import { describe, expect, it } from "vitest";
import { proposeLogSession, type CoachSession } from "./log-proposal";
import type { PlanEvaluation } from "./plan-proposal";
import type { LogExtraProposal, LogSessionProposal } from "./proposals";
import type { EditRequest } from "@/lib/plan/edit-request";
import { STALE } from "@/lib/plan/plan-messages";

// Miércoles 16 de diciembre de 2026: la semana va del lunes 14 al domingo 20.
const today = "2026-12-16";
const names = { swimming: "Natación", tennis: "Tenis", running: "Trote", hiking: "Trekking", football: "Fútbol", gym: "Gimnasio" };
const S = (id: string, date: string, sport_id: string, status = "pending", alt_sport_id: string | null = null, duration_min = 45): CoachSession => ({
  id,
  date,
  sport_id,
  alt_sport_id,
  status,
  duration_min,
});
const sessions = [
  S("s1", "2026-12-14", "swimming", "skipped"),
  S("s2", "2026-12-15", "football", "pending", "running"),
  S("s3", "2026-12-16", "swimming"),
  S("s4", "2026-12-16", "gym", "done"),
  S("s5", "2026-12-18", "tennis"),
  S("s6", "2026-12-15", "hiking", "moved"),
];
const PLAN = "0b6a1f7e-3c2d-4e5f-8a9b-1c2d3e4f5a60";
const saved = (over: object = {}): PlanEvaluation => ({
  planId: PLAN,
  result: {
    kind: "save",
    notices: [],
    rpc: {
      expectedPlanId: PLAN,
      expectedStatuses: {},
      sessions: [],
      targetDaysAdjust: 0,
      targetLoad: 0,
      rationale: "Editaste tu semana. Tu meta de esta semana: 3 días.",
      warnings: [],
      acceptedRules: [],
      ...over,
    },
  },
});
const evaluate = async () => saved();
const w = { today, sessions, names, evaluate };
const card = async (args: Record<string, unknown>) => (await proposeLogSession(args, w)).proposal as LogSessionProposal | undefined;
const err = async (args: Record<string, unknown>) => JSON.stringify((await proposeLogSession(args, w)).forModel);

describe("proposeLogSession", () => {
  it("natación de hoy con metros: tarjeta con el resumen y los campos del formulario", async () => {
    const p = (await card({ date: today, sport: "natación", durationMin: 40, distanceM: 1500 }))!;
    expect(p).toMatchObject({ kind: "log_session", sessionId: "s3", sportId: "swimming", date: today });
    expect(p.form).toEqual({ duration: "40", distance: "1500", elevation: "", route: "", intensity: "" });
    expect(p.title).toBe("Hoy, miércoles 16 de diciembre: Registrar natación");
    expect(p.detail).toContain("40 min · 1.500 m · 2:40/100 m.");
    expect(await err({ date: today, sport: "natación", durationMin: 40, distanceM: 1500 })).toContain("NO está registrado");
  });

  it("el deporte se reconoce por nombre o id, sin importar mayúsculas ni tildes", async () => {
    expect((await card({ date: today, sport: "NATACION", durationMin: 30, intensity: "easy" }))?.sessionId).toBe("s3");
    expect((await card({ date: today, sport: "swimming", durationMin: 30, intensity: "easy" }))?.sessionId).toBe("s3");
  });

  it("no inventa datos: sin intensidad (y sin metros en natación) le pide al modelo que pregunte", async () => {
    expect(await card({ date: today, sport: "natación", durationMin: 40 })).toBeUndefined();
    expect(await err({ date: today, sport: "natación", durationMin: 40 })).toContain("Pregúntale");
    expect(await card({ date: today, sport: "natación", intensity: "easy" })).toBeUndefined();
  });

  it("plan B: registrar trote en la sesión de fútbol lo dice", async () => {
    const p = (await card({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5000, intensity: "moderate" }))!;
    expect(p).toMatchObject({ sessionId: "s2", sportId: "running" });
    expect(p.form.distance).toBe("5");
    expect(p.detail).toContain("Como plan B de tu sesión de fútbol.");
  });

  it("revisa que la distancia calce con el tiempo (mismas reglas del formulario)", async () => {
    expect(await card({ date: today, sport: "natación", durationMin: 10, distanceM: 5000 })).toBeUndefined();
    expect(await err({ date: today, sport: "natación", durationMin: 10, distanceM: 5000 })).toContain("récord mundial");
  });

  it("solo esta semana o la pasada, y hasta hoy", async () => {
    expect(await err({ date: "2026-12-18", sport: "tenis", durationMin: 60, intensity: "easy" })).toContain("todavía no llega");
    expect(await err({ date: "2026-12-06", sport: "tenis", durationMin: 60, intensity: "easy" })).toContain("desde el 2026-12-07");
    expect(await err({ date: "mañana", sport: "tenis" })).toContain("Fecha inválida");
  });

  it("la semana pasada (ADR 0035): registra la del plan y también lo que no estaba", async () => {
    const last = { ...w, sessions: [...sessions, S("p1", "2026-12-13", "swimming")] };
    const p = await proposeLogSession({ date: "2026-12-13", sport: "natación", durationMin: 40, intensity: "easy" }, last);
    expect(p.proposal).toMatchObject({ kind: "log_session", sessionId: "p1" });
    const extra = (await proposeLogSession({ date: "2026-12-13", sport: "tenis", durationMin: 60, intensity: "hard" }, last)).proposal as LogExtraProposal;
    expect(extra.kind).toBe("log_extra");
    expect(extra.detail).toContain("la meta de la semana pasada");
    // "Tu meta de esta semana: 3 días." sería falso ahí.
    expect(extra.detail).not.toContain("esta semana");
  });

  it("una sesión movida no cuenta: se registra fuera del plan", async () => {
    const r = await proposeLogSession({ date: "2026-12-15", sport: "trekking", durationMin: 120, intensity: "easy" }, w);
    expect(r.proposal).toMatchObject({ kind: "log_extra" });
  });

  it("una no hecha queda hecha; una ya registrada se corrige (y lo dice)", async () => {
    expect((await card({ date: "2026-12-14", sport: "natación", durationMin: 30, intensity: "easy" }))?.detail).toContain("queda como hecha");
    const gym = (await card({ date: today, sport: "gimnasio", durationMin: 50, intensity: "moderate" }))!;
    expect(gym.detail).toContain("Reemplaza lo que habías registrado");
    expect(gym.detail).toContain("se conservan");
  });

  it("dos sesiones del mismo deporte: pregunta (con los minutos planificados) y elige con plannedMin", async () => {
    const two = [S("a", today, "tennis", "done", null, 60), S("b", today, "tennis", "pending", null, 90)];
    const ask = JSON.stringify((await proposeLogSession({ date: today, sport: "tenis", durationMin: 60, intensity: "easy" }, { today, sessions: two, names, evaluate })).forModel);
    expect(ask).toContain("más de una");
    expect(ask).toContain("60 min (ya registrada) o 90 min");
    const pick = await proposeLogSession({ date: today, sport: "tenis", durationMin: 70, intensity: "easy", plannedMin: 60 }, { today, sessions: two, names, evaluate });
    expect((pick.proposal as LogSessionProposal).sessionId).toBe("a");
    const none = await proposeLogSession({ date: today, sport: "tenis", durationMin: 70, intensity: "easy", plannedMin: 30 }, { today, sessions: two, names, evaluate });
    expect(none.proposal).toBeUndefined();
  });

  it("si son iguales también en minutos, no pregunta en círculo: manda a Inicio", async () => {
    const twins = [S("a", today, "swimming"), S("b", today, "swimming")];
    const r = await proposeLogSession({ date: today, sport: "natación", durationMin: 40, intensity: "easy", plannedMin: 45 }, { today, sessions: twins, names, evaluate });
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("Inicio");
  });

  it("plan B con su propia duración: plannedMin y 'mismos minutos' usan la del plan B", async () => {
    const s = [{ ...S("f", "2026-12-15", "football", "pending", "running", 90), alt_duration_min: 40 }];
    const r = await proposeLogSession({ date: "2026-12-15", sport: "trote", durationMin: 40, distanceM: 6000, intensity: "easy" }, { today, sessions: s, names, evaluate });
    expect((r.proposal as LogSessionProposal).detail).toContain("mismos minutos que lo planificado");
  });

  it("resguardo de unidades: una distancia ínfima pide confirmar en metros", async () => {
    expect(await card({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5, intensity: "easy" })).toBeUndefined();
    expect(await err({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5, intensity: "easy" })).toContain("5 km = 5000");
    expect(await card({ date: today, sport: "natación", durationMin: 30, distanceM: 10 })).toBeUndefined();
    expect(await card({ date: today, sport: "natación", durationMin: 5, distanceM: 50 })).toBeDefined();
    expect(await err({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 0, intensity: "easy" })).toContain("METROS");
  });

  it("fechas imposibles se rechazan como inválidas", async () => {
    expect(await err({ date: "2026-12-99", sport: "natación", durationMin: 30, intensity: "easy" })).toContain("Fecha inválida");
  });

  it("sin minutos, pide preguntar; con los mismos minutos del plan, la tarjeta pide revisarlo", async () => {
    expect(await card({ date: today, sport: "natación", distanceM: 1500 })).toBeUndefined();
    expect(await err({ date: today, sport: "natación", distanceM: 1500 })).toContain("Pregúntale");
    expect((await card({ date: today, sport: "natación", durationMin: 45, distanceM: 1500 }))!.detail).toContain("mismos minutos que lo planificado");
  });

  it("avisa al modelo lo que no se anota en ese deporte", async () => {
    const gym = await proposeLogSession({ date: today, sport: "gimnasio", durationMin: 50, intensity: "moderate", distanceM: 3000 }, w);
    expect(gym.proposal).toBeDefined();
    expect(JSON.stringify(gym.forModel)).toContain("no se anota la distancia");
  });

  it("tipos raros se rechazan", async () => {
    expect(await err({ date: today, sport: "natación", durationMin: "40", distanceM: 1500 })).toContain("durationMin");
    expect(await err({ date: today, sport: "natación", durationMin: 40, distanceM: "1500" })).toContain("distanceM");
    expect(await err({ date: today, durationMin: 40 })).toContain("Falta el deporte");
  });

  it("trekking: desnivel y nombre del cerro; otros deportes los ignoran", async () => {
    const hike = [S("h", today, "hiking")];
    const p = (await proposeLogSession(
      { date: today, sport: "trekking", durationMin: 180, distanceM: 10500, elevationM: 600, route: "La Campana", intensity: "moderate" },
      { today, sessions: hike, names, evaluate },
    )).proposal as LogSessionProposal;
    expect(p.form).toMatchObject({ distance: "10.5", elevation: "600", route: "La Campana" });
    expect((await card({ date: today, sport: "natación", durationMin: 30, intensity: "easy", elevationM: 500, route: "x" }))!.form).toMatchObject({ elevation: "", route: "" });
  });
});

describe("proposeLogSession — fuera del plan (ADR 0034)", () => {
  const tennis = { date: today, sport: "tenis", durationMin: 100, intensity: "hard" };

  it("hoy tocaba natación y jugó tenis: tarjeta que lo agrega como hecho, y dice qué sigue pendiente", async () => {
    const asked: EditRequest[] = [];
    const pending = { date: today, sportId: "swimming", durationMin: 45, intensity: "easy", status: "pending" };
    const r = await proposeLogSession(tennis, {
      ...w,
      userSaid: ["Jugue tenis intensamente durante 100 minutos"],
      evaluate: async (req) => {
        asked.push(req);
        return saved({ sessions: [pending] });
      },
    });
    const p = r.proposal as LogExtraProposal;
    const req = { kind: "add", session: { date: today, sportId: "tennis", durationMin: 100, intensity: "hard" }, done: true };
    expect(asked).toEqual([req]);
    expect(p).toMatchObject({ kind: "log_extra", planId: PLAN, date: today, req });
    expect(p.form).toEqual({ duration: "100", distance: "", elevation: "", route: "", intensity: "hard" });
    expect(p.title).toBe("Hoy, miércoles 16 de diciembre: Registrar tenis fuera del plan");
    expect(p.detail).toContain("100 min · intensidad exigente.");
    expect(p.detail).toContain("sigue pendiente (natación)");
    expect(p.detail).toContain("Tu meta de esta semana: 3 días.");
    expect(JSON.stringify(r.forModel)).toContain("NO está registrado");
  });

  it("los datos se piden igual que en una del plan: sin intensidad o con minutos que no dijo, pregunta", async () => {
    expect((await proposeLogSession({ ...tennis, intensity: undefined }, w)).proposal).toBeUndefined();
    const r = await proposeLogSession(tennis, { ...w, userSaid: ["Jugué tenis intenso"] });
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("no dijo 100 minutos");
  });

  it("natación con metros no pide intensidad; más de 300 min se acotan en el plan, no en el registro", async () => {
    const swim = (await proposeLogSession({ date: "2026-12-15", sport: "natación", durationMin: 40, distanceM: 1500 }, w)).proposal as LogExtraProposal;
    expect(swim.form).toMatchObject({ distance: "1500", intensity: "" });
    const hike = (await proposeLogSession({ date: "2026-12-14", sport: "trekking", durationMin: 420, intensity: "moderate" }, w)).proposal as LogExtraProposal;
    expect(hike.req.session.durationMin).toBe(300);
    expect(hike.form.duration).toBe("420");
  });

  it("sin tarjeta si el deporte no existe, no es de los suyos, el plan cambió o no se pudo leer", async () => {
    const text = async (args: Record<string, unknown>, ev: () => Promise<PlanEvaluation>) => {
      const r = await proposeLogSession(args, { ...w, evaluate: ev });
      expect(r.proposal).toBeUndefined();
      return JSON.stringify(r.forModel);
    };
    const fails = (message: string) => async (): Promise<PlanEvaluation> => ({ planId: PLAN, result: { kind: "error", message } });
    expect(await text({ ...tennis, sport: "curling" }, evaluate)).toContain("no está en la app");
    expect(await text(tennis, fails("Ese deporte no está entre los tuyos."))).toContain("entre los tuyos");
    const stale = await text(tennis, fails(STALE));
    expect(stale).toContain("abra Inicio");
    expect(stale).not.toContain("Cierra");
    expect(await text(tennis, async () => Promise.reject(new Error("db")))).toContain("No pude revisar");
  });
});
