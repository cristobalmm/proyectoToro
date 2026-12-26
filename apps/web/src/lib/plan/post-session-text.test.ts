import { describe, expect, it } from "vitest";
import type { PostSessionCard } from "@coach/core";
import { cardView, formatDuration, formatPace } from "./post-session-text";
import { sourceLinks } from "./sources";

const card = (extra: Partial<PostSessionCard> = {}): PostSessionCard => ({
  sportId: "swimming",
  durationMin: 45,
  distanceM: 1500,
  paceSecPer100m: 180,
  paceSecPerKm: null,
  elevationGainM: null,
  energy: { kind: "estimate", kcal: 441, met: 8, basis: "speed" },
  worked: { groups: [{ label: "Tren superior", muscles: ["dorsal ancho", "tríceps"] }], caveat: "Ojo: falta estudiar más.", sources: ["F3"] },
  progress: [],
  route: null,
  ...extra,
});

describe("formatPace", () => {
  it("minutos:segundos por 100 m", () => {
    expect(formatPace(180)).toBe("3:00");
    expect(formatPace(155)).toBe("2:35");
    expect(formatPace(65)).toBe("1:05");
  });
});

describe("cardView", () => {
  it("título con duración, distancia y ritmo", () => {
    const v = cardView(card(), "Natación");
    expect(v.title).toBe("Natación: 45 min, 1.500 m");
    expect(v.pace).toBe("Ritmo: 3:00 /100 m");
  });

  it("sin distancia no hay ritmo", () => {
    const v = cardView(card({ distanceM: null, paceSecPer100m: null }), "Tenis");
    expect(v.title).toBe("Tenis: 45 min");
    expect(v.pace).toBeNull();
  });

  it("energía estimada: sin decimales falsos y dice de dónde sale", () => {
    expect(cardView(card(), "Natación").energy).toEqual({
      text: "≈ 441 kcal (estimado)",
      note: "Según tu velocidad y tu peso. Tu ritmo promedio incluye las pausas, así que la estimación queda baja. Es una estimación: tu gasto real puede ser distinto.",
      addWeight: false,
    });
    expect(cardView(card({ energy: { kind: "estimate", kcal: 300, met: 6.8, basis: "intensity" } }), "Tenis").energy?.note).toMatch(/intensidad que registraste/);
    expect(cardView(card({ energy: { kind: "estimate", kcal: 300, met: 6.8, basis: "default" } }), "Tenis").energy?.note).toMatch(/moderada/);
  });

  it("sin peso invita a registrarlo; sin datos del deporte no dice nada", () => {
    expect(cardView(card({ energy: { kind: "needs_weight" } }), "Natación").energy).toEqual({
      text: "Energía estimada",
      note: "Registra tu peso para ver cuánta energía gastaste (estimado).",
      addWeight: true,
    });
    expect(cardView(card({ energy: { kind: "unavailable" } }), "Fútbol").energy).toBeNull();
  });

  it("progreso en palabras, honesto en ambos sentidos", () => {
    const p = (progress: PostSessionCard["progress"]) => cardView(card({ progress }), "Natación").progress;
    // El historial que se lee es del último año: no se afirma "la primera" de toda la vida.
    expect(p([{ kind: "first_of_sport" }])).toEqual(["Tu primera sesión de natación registrada en el último año: desde la próxima podrás compararte."]);
    expect(p([{ kind: "pace_vs_recent", deltaSec: -6, recentSecPer100m: 186, sessions: 3 }])).toEqual([
      "6 s/100 m más rápido que tu ritmo reciente (3:06, tus últimas 3 nadadas con distancia).",
    ]);
    expect(p([{ kind: "pace_vs_recent", deltaSec: 4, recentSecPer100m: 176, sessions: 2 }])).toEqual([
      "4 s/100 m más lento que tu ritmo reciente (2:56, tus últimas 2 nadadas con distancia).",
    ]);
    expect(p([{ kind: "pace_vs_recent", deltaSec: 0, recentSecPer100m: 180, sessions: 2 }])).toEqual([
      "Mismo ritmo que tu ritmo reciente (3:00, tus últimas 2 nadadas con distancia).",
    ]);
    expect(p([{ kind: "pace_vs_recent", deltaSec: -1, recentSecPer100m: 181, sessions: 2 }])[0]).toMatch(/^1 s\/100 m más rápido/);
    expect(p([{ kind: "longest_in_28d", metric: "distance", value: 1800 }])).toEqual(["Tu mayor distancia en una sesión de los últimos 28 días: 1.800 m."]);
    expect(cardView(card({ progress: [{ kind: "longest_in_28d", metric: "duration", value: 90 }] }), "Tenis").progress).toEqual([
      "Tu sesión de tenis más larga de los últimos 28 días: 90 min.",
    ]);
  });

  it("qué trabajaste pasa tal cual, con su advertencia", () => {
    const v = cardView(card(), "Natación");
    expect(v.worked?.groups[0]).toEqual({ label: "Tren superior", muscles: ["dorsal ancho", "tríceps"] });
    expect(v.worked?.caveat).toBe("Ojo: falta estudiar más.");
    expect(v.worked?.sources).toEqual(sourceLinks(["F3"]));
    expect(v.worked?.title).toBe("Qué trabaja la natación");
    expect(cardView(card({ worked: null }), "Fútbol").worked).toBeNull();
  });
});

describe("cardView — trote y trekking (ADR 0019)", () => {
  it("trote: km y ritmo por km", () => {
    const v = cardView(card({ sportId: "running", durationMin: 30, distanceM: 5200, paceSecPer100m: null, paceSecPerKm: 346 }), "Trote");
    expect(v.title).toBe("Trote: 30 min, 5,2 km");
    expect(v.pace).toBe("Ritmo: 5:46 /km");
  });

  it("trekking: km y desnivel; la energía por pendiente dice que incluye bajadas", () => {
    const v = cardView(
      card({
        sportId: "hiking",
        durationMin: 180,
        distanceM: 10000,
        paceSecPer100m: null,
        elevationGainM: 600,
        energy: { kind: "estimate", kcal: 1168, met: 7.0, basis: "grade" },
      }),
      "Trekking",
    );
    expect(v.title).toBe("Trekking: 180 min, 10 km, 600 m de desnivel");
    expect(v.pace).toBeNull();
    expect(v.energy?.note).toMatch(/pendiente/);
    expect(v.energy?.note).toMatch(/bajadas/);
  });
});

describe("formatDuration", () => {
  it("minutos, horas y horas con minutos", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(120)).toBe("2 h");
    expect(formatDuration(142)).toBe("2 h 22 min");
  });
});

describe("cardView — nombre del trekking (ADR 0020)", () => {
  const hike = (route: PostSessionCard["route"]) => cardView(card({ sportId: "hiking", paceSecPer100m: null, route }), "Trekking").route;

  it("sin nombre no hay sección", () => {
    expect(hike(null)).toBeNull();
  });
  it("primera vez", () => {
    expect(hike({ kind: "first_time", name: "Cerro Manquehue" })).toEqual({
      title: "Cerro Manquehue",
      text: "Primera vez que registras Cerro Manquehue: la próxima vez que vayas compararemos tu tiempo.",
      note: null,
    });
  });
  it("más rápido que tu mejor vez, con la aclaración del tiempo total", () => {
    const r = hike({ kind: "vs_best", name: "Cerro Manquehue", bestMin: 142, deltaMin: -12, comparable: 3, assumed: false })!;
    expect(r.text).toBe("12 min menos que tu mejor vez (2 h 22 min, de 3 salidas).");
    expect(r.note).toBe("Es el tiempo total de la salida, con pausas y bajada.");
  });
  it("más lento que tu única salida parecida (no dice \"la última\": otras pudieron ser por otra ruta)", () => {
    const r = hike({ kind: "vs_best", name: "La Campana", bestMin: 300, deltaMin: 75, comparable: 1, assumed: false })!;
    expect(r.text).toBe("1 h 15 min más que tu salida parecida anterior (5 h).");
  });
  it("mismo tiempo", () => {
    expect(hike({ kind: "vs_best", name: "X", bestMin: 90, deltaMin: 0, comparable: 2, assumed: false })!.text).toBe(
      "Mismo tiempo que tu mejor vez (1 h 30 min, de 2 salidas).",
    );
  });
  it("si no se pudo verificar la ruta, lo dice", () => {
    expect(hike({ kind: "vs_best", name: "X", bestMin: 90, deltaMin: -5, comparable: 2, assumed: true })!.note).toContain(
      "no pudimos confirmar que fuera la misma ruta",
    );
  });
  it("rutas distintas no se comparan", () => {
    expect(hike({ kind: "not_comparable", name: "Cerro Manquehue", previous: 2 })!.text).toBe(
      "Ya registraste Cerro Manquehue, pero con otra distancia o desnivel (más de 10% de diferencia): no comparamos tiempos de rutas distintas.",
    );
  });
});
