import { describe, expect, it } from "vitest";
import { proposeLogSession, type CoachSession } from "./log-proposal";
import type { LogSessionProposal } from "./proposals";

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
const w = { today, sessions, names };
const card = (args: Record<string, unknown>) => proposeLogSession(args, w).proposal as LogSessionProposal | undefined;
const err = (args: Record<string, unknown>) => JSON.stringify(proposeLogSession(args, w).forModel);

describe("proposeLogSession", () => {
  it("natación de hoy con metros: tarjeta con el resumen y los campos del formulario", () => {
    const p = card({ date: today, sport: "natación", durationMin: 40, distanceM: 1500 })!;
    expect(p).toMatchObject({ kind: "log_session", sessionId: "s3", sportId: "swimming", date: today });
    expect(p.form).toEqual({ duration: "40", distance: "1500", elevation: "", route: "", intensity: "" });
    expect(p.title).toBe("Hoy, miércoles 16 de diciembre: Registrar natación");
    expect(p.detail).toContain("40 min · 1.500 m · 2:40/100 m.");
    expect(err({ date: today, sport: "natación", durationMin: 40, distanceM: 1500 })).toContain("NO está registrado");
  });

  it("el deporte se reconoce por nombre o id, sin importar mayúsculas ni tildes", () => {
    expect(card({ date: today, sport: "NATACION", durationMin: 30, intensity: "easy" })?.sessionId).toBe("s3");
    expect(card({ date: today, sport: "swimming", durationMin: 30, intensity: "easy" })?.sessionId).toBe("s3");
  });

  it("no inventa datos: sin intensidad (y sin metros en natación) le pide al modelo que pregunte", () => {
    expect(card({ date: today, sport: "natación", durationMin: 40 })).toBeUndefined();
    expect(err({ date: today, sport: "natación", durationMin: 40 })).toContain("Pregúntale");
    expect(card({ date: today, sport: "natación", intensity: "easy" })).toBeUndefined();
  });

  it("plan B: registrar trote en la sesión de fútbol lo dice", () => {
    const p = card({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5000, intensity: "moderate" })!;
    expect(p).toMatchObject({ sessionId: "s2", sportId: "running" });
    expect(p.form.distance).toBe("5");
    expect(p.detail).toContain("Como plan B de tu sesión de fútbol.");
  });

  it("revisa que la distancia calce con el tiempo (mismas reglas del formulario)", () => {
    expect(card({ date: today, sport: "natación", durationMin: 10, distanceM: 5000 })).toBeUndefined();
    expect(err({ date: today, sport: "natación", durationMin: 10, distanceM: 5000 })).toContain("récord mundial");
  });

  it("solo esta semana y hasta hoy", () => {
    expect(err({ date: "2026-12-18", sport: "tenis", durationMin: 60, intensity: "easy" })).toContain("todavía no llega");
    expect(err({ date: "2026-12-13", sport: "tenis", durationMin: 60, intensity: "easy" })).toContain("esta semana");
    expect(err({ date: "mañana", sport: "tenis" })).toContain("Fecha inválida");
  });

  it("si el deporte no estaba en el plan ese día, dice qué había y manda a Inicio", () => {
    const e = err({ date: today, sport: "tenis", durationMin: 60, intensity: "easy" });
    expect(e).toContain("Natación y Gimnasio");
    expect(e).toContain("Inicio");
    const none = proposeLogSession({ date: today, sport: "tenis", durationMin: 60, intensity: "easy" }, { today, sessions: [], names });
    expect(JSON.stringify(none.forModel)).toContain("no había sesiones");
  });

  it("una sesión movida no cuenta", () => {
    expect(card({ date: "2026-12-15", sport: "trekking", durationMin: 120, intensity: "easy" })).toBeUndefined();
  });

  it("una no hecha queda hecha; una ya registrada se corrige (y lo dice)", () => {
    expect(card({ date: "2026-12-14", sport: "natación", durationMin: 30, intensity: "easy" })?.detail).toContain("queda como hecha");
    const gym = card({ date: today, sport: "gimnasio", durationMin: 50, intensity: "moderate" })!;
    expect(gym.detail).toContain("Reemplaza lo que habías registrado");
    expect(gym.detail).toContain("se conservan");
  });

  it("dos sesiones del mismo deporte: pregunta (con los minutos planificados) y elige con plannedMin", () => {
    const two = [S("a", today, "tennis", "done", null, 60), S("b", today, "tennis", "pending", null, 90)];
    const ask = JSON.stringify(proposeLogSession({ date: today, sport: "tenis", durationMin: 60, intensity: "easy" }, { today, sessions: two, names }).forModel);
    expect(ask).toContain("más de una");
    expect(ask).toContain("60 min (ya registrada) o 90 min");
    const pick = proposeLogSession({ date: today, sport: "tenis", durationMin: 70, intensity: "easy", plannedMin: 60 }, { today, sessions: two, names });
    expect((pick.proposal as LogSessionProposal).sessionId).toBe("a");
    const none = proposeLogSession({ date: today, sport: "tenis", durationMin: 70, intensity: "easy", plannedMin: 30 }, { today, sessions: two, names });
    expect(none.proposal).toBeUndefined();
  });

  it("si son iguales también en minutos, no pregunta en círculo: manda a Inicio", () => {
    const twins = [S("a", today, "swimming"), S("b", today, "swimming")];
    const r = proposeLogSession({ date: today, sport: "natación", durationMin: 40, intensity: "easy", plannedMin: 45 }, { today, sessions: twins, names });
    expect(r.proposal).toBeUndefined();
    expect(JSON.stringify(r.forModel)).toContain("Inicio");
  });

  it("plan B con su propia duración: plannedMin y 'mismos minutos' usan la del plan B", () => {
    const s = [{ ...S("f", "2026-12-15", "football", "pending", "running", 90), alt_duration_min: 40 }];
    const r = proposeLogSession({ date: "2026-12-15", sport: "trote", durationMin: 40, distanceM: 6000, intensity: "easy" }, { today, sessions: s, names });
    expect((r.proposal as LogSessionProposal).detail).toContain("mismos minutos que lo planificado");
  });

  it("resguardo de unidades: una distancia ínfima pide confirmar en metros", () => {
    expect(card({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5, intensity: "easy" })).toBeUndefined();
    expect(err({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5, intensity: "easy" })).toContain("5 km = 5000");
    expect(card({ date: today, sport: "natación", durationMin: 30, distanceM: 10 })).toBeUndefined();
    expect(card({ date: today, sport: "natación", durationMin: 5, distanceM: 50 })).toBeDefined();
    expect(err({ date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 0, intensity: "easy" })).toContain("METROS");
  });

  it("fechas imposibles se rechazan como inválidas", () => {
    expect(err({ date: "2026-12-99", sport: "natación", durationMin: 30, intensity: "easy" })).toContain("Fecha inválida");
  });

  it("si el deporte no calza, el mensaje incluye el plan B", () => {
    expect(err({ date: "2026-12-15", sport: "tenis", durationMin: 30, intensity: "easy" })).toContain("Fútbol (plan B: Trote)");
  });

  it("sin minutos, pide preguntar; con los mismos minutos del plan, la tarjeta pide revisarlo", () => {
    expect(card({ date: today, sport: "natación", distanceM: 1500 })).toBeUndefined();
    expect(err({ date: today, sport: "natación", distanceM: 1500 })).toContain("Pregúntale");
    expect(card({ date: today, sport: "natación", durationMin: 45, distanceM: 1500 })!.detail).toContain("mismos minutos que lo planificado");
  });

  it("avisa al modelo lo que no se anota en ese deporte", () => {
    const gym = proposeLogSession({ date: today, sport: "gimnasio", durationMin: 50, intensity: "moderate", distanceM: 3000 }, w);
    expect(gym.proposal).toBeDefined();
    expect(JSON.stringify(gym.forModel)).toContain("no se anota la distancia");
  });

  it("tipos raros se rechazan", () => {
    expect(err({ date: today, sport: "natación", durationMin: "40", distanceM: 1500 })).toContain("durationMin");
    expect(err({ date: today, sport: "natación", durationMin: 40, distanceM: "1500" })).toContain("distanceM");
    expect(err({ date: today, durationMin: 40 })).toContain("Falta el deporte");
  });

  it("trekking: desnivel y nombre del cerro; otros deportes los ignoran", () => {
    const hike = [S("h", today, "hiking")];
    const p = proposeLogSession(
      { date: today, sport: "trekking", durationMin: 180, distanceM: 10500, elevationM: 600, route: "La Campana", intensity: "moderate" },
      { today, sessions: hike, names },
    ).proposal as LogSessionProposal;
    expect(p.form).toMatchObject({ distance: "10.5", elevation: "600", route: "La Campana" });
    expect(card({ date: today, sport: "natación", durationMin: 30, intensity: "easy", elevationM: 500, route: "x" })!.form).toMatchObject({ elevation: "", route: "" });
  });
});
