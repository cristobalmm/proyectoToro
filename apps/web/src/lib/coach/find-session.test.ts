import { describe, expect, it } from "vitest";
import { findSession, norm, type CoachSession } from "./find-session";

const names = { swimming: "Natación", tennis: "Tenis", football: "Fútbol", running: "Trote" };
const S = (id: string, sport_id: string, extra: Partial<CoachSession> = {}): CoachSession => ({
  id, date: "2026-12-16", sport_id, alt_sport_id: null, status: "pending", duration_min: 45, ...extra,
});
const texts = { notFound: "NF", twins: "TW" };
const find = (args: Record<string, unknown>, sessions: CoachSession[]) => findSession(args, "2026-12-16", { sessions, names }, texts);
const msg = (r: ReturnType<typeof find>) => (r.ok ? "" : JSON.stringify(r.outcome.forModel));

describe("norm", () => {
  it("sin mayúsculas, tildes ni espacios a los lados", () => expect(norm("  Natación ")).toBe("natacion"));
});

describe("findSession", () => {
  it("por nombre o id; las movidas no cuentan", () => {
    expect(find({ sport: "TENIS" }, [S("a", "tennis")])).toMatchObject({ ok: true, sportId: "tennis" });
    expect(find({ sport: "tennis" }, [S("a", "tennis", { status: "moved" })]).ok).toBe(false);
  });
  it("por plan B: devuelve la sesión y el deporte nombrado, con los minutos del plan B", () => {
    const r = find({ sport: "trote" }, [S("f", "football", { alt_sport_id: "running", alt_duration_min: 30, duration_min: 90 })]);
    expect(r.ok && r.session.id).toBe("f");
    expect(r.ok && r.sportId).toBe("running");
    expect(r.ok && r.plannedOf(r.session)).toBe(30);
  });
  it("sin coincidencias: dice qué había (con plan B) y agrega el texto del llamador", () => {
    const m = msg(find({ sport: "natación" }, [S("f", "football", { alt_sport_id: "running" })]));
    expect(m).toContain("Fútbol (plan B: Trote)");
    expect(m).toContain("NF");
    expect(msg(find({ sport: "natación" }, []))).toContain("no había sesiones");
    expect(msg(find({}, [S("a", "tennis")]))).toContain("Falta el deporte");
  });
  it("dos del mismo deporte: pregunta; plannedMin elige; si son iguales, texto de gemelas", () => {
    const two = [S("a", "tennis", { duration_min: 60, status: "done" }), S("b", "tennis", { duration_min: 90 })];
    expect(msg(find({ sport: "tenis" }, two))).toContain("60 min (ya registrada) o 90 min");
    expect(find({ sport: "tenis", plannedMin: 90 }, two)).toMatchObject({ ok: true, session: { id: "b" } });
    expect(find({ sport: "tenis", plannedMin: 30 }, two).ok).toBe(false);
    const twins = [S("a", "tennis"), S("b", "tennis")];
    expect(msg(find({ sport: "tenis", plannedMin: 45 }, twins))).toContain("TW");
  });
});
