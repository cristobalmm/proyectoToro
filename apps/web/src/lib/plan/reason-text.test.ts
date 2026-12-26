import { describe, expect, it } from "vitest";
import { canStretchSession, parseReasons, reasonText, whyLines } from "./reason-text";

const NAMES: Record<string, string> = { swimming: "Natación", tennis: "Tenis" };
const name = (id: string) => NAMES[id] ?? id;

describe("parseReasons", () => {
  it("lee las razones válidas y descarta lo desconocido o mal formado", () => {
    expect(
      parseReasons([
        { code: "spread" },
        { code: "focus", sportId: "swimming" },
        { code: "hard" },
        { code: "long", typicalMin: 45, durationMin: 56 },
        { code: "capped", recentMaxMin: 30, durationMin: 33 },
        { code: "resume", sportId: "swimming", days: 20 },
        { code: "resume", sportId: "swimming", days: 3 },
        { code: "zone" },
        { code: "stretch", recentMaxMin: 45, maxMin: 49 },
        { code: "stretch", recentMaxMin: 45 },
        { code: "inventada" },
        { code: "focus" },
        { code: "long", typicalMin: "45", durationMin: 56 },
        null,
        "spread",
      ]),
    ).toEqual([
      { code: "spread" },
      { code: "focus", sportId: "swimming" },
      { code: "hard" },
      { code: "long", typicalMin: 45, durationMin: 56 },
      { code: "capped", recentMaxMin: 30, durationMin: 33 },
      { code: "resume", sportId: "swimming", days: 20 },
      { code: "zone" },
      { code: "stretch", recentMaxMin: 45, maxMin: 49 },
    ]);
  });
  it("sin lista o sin nada válido = null", () => {
    expect(parseReasons(null)).toBeNull();
    expect(parseReasons({ code: "spread" })).toBeNull();
    expect(parseReasons([{ code: "x" }])).toBeNull();
  });
});

describe("reasonText", () => {
  it("cada código en español", () => {
    expect(reasonText({ code: "focus", sportId: "swimming" }, name)).toBe("Natación es tu deporte foco: el motor le da la mayoría de las sesiones nuevas.");
    expect(reasonText({ code: "spread" }, name)).toBe("Se eligió entre tus horarios disponibles sin pegarlo a otra sesión de la semana.");
    expect(reasonText({ code: "available" }, name)).toContain("quedó al lado de otra sesión");
    expect(reasonText({ code: "place_shift", sportId: "tennis" }, name)).toContain("reacomodó la semana");
    expect(reasonText({ code: "rotation", sportId: "tennis" }, name)).toBe("Turno de tenis: tus otros deportes se van turnando.");
    expect(reasonText({ code: "recovery" }, name)).toBe("Suave porque viene justo después de una sesión exigente.");
    expect(reasonText({ code: "long", typicalMin: 45, durationMin: 56 }, name)).toBe(
      "Tu sesión larga de la semana: 56 min en vez de tus 45 habituales, para progresar de a poco.",
    );
    expect(reasonText({ code: "place", sportId: "tennis" }, name)).toContain("tenis sí se puede");
    expect(reasonText({ code: "plan_b", sportId: "swimming" }, name)).toBe(
      "Va con plan B: el fútbol depende de juntar gente; si no se arma, natación cuenta igual para tu semana.",
    );
    expect(reasonText({ code: "no_plan_b", sportId: "tennis" }, name)).toContain("no tenía un plan B posible");
    expect(reasonText({ code: "resume", sportId: "swimming", days: 20 }, name)).toBe(
      "Al armar la semana llevabas 20 días sin natación: este turno es para retomar ese deporte y no perder lo ganado en él (técnica y músculos propios).",
    );
    expect(reasonText({ code: "strength", sportId: "tennis" }, name)).toBe("Tenis para tener 1 día de fuerza esta semana (la OMS recomienda 2).");
    expect(reasonText({ code: "variety", sportId: "tennis" }, name)).toBe("Turno de tenis para variar: la variedad ayuda a sostener el hábito.");
    expect(reasonText({ code: "zone" }, name)).toContain("criterio práctico");
    expect(reasonText({ code: "muscles", sportId: "swimming", groups: ["chest", "back"] }, name)).toContain("carga pecho y espalda, y eso no aparece como foco en tus registros");
  });
});

describe("reasonText: sesión acortada por el tope (ADR 0026)", () => {
  const capped = (recentMaxMin: number, durationMin: number) => reasonText({ code: "capped", recentMaxMin, durationMin }, name);
  it("redondeada y sin crecer: dice el tope real y hasta dónde puedes llegar", () => {
    expect(capped(35, 35)).toBe(
      "35 min: tu sesión más larga de este deporte en los últimos 30 días fue de 35 min, y conviene no pasarla por más de 10% (38 min). Lo redondeamos hacia abajo. Si ese día andas bien, puedes llegar a 38: al registrar una más larga, sube tu tope para las próximas.",
    );
  });
  it("redondeada pero ya más larga que la anterior: no invita a alargarla", () => {
    expect(capped(47, 50)).toContain("(51 min). Lo redondeamos hacia abajo.");
    expect(capped(47, 50)).not.toContain("puedes llegar");
  });
  it("el tope justo, o un plan guardado antes del redondeo: no habla de redondear", () => {
    expect(capped(50, 55)).toBe(
      "55 min y no más: tu sesión más larga de este deporte en los últimos 30 días fue de 50 min, y conviene no pasarla por más de 10%.",
    );
    expect(capped(35, 38)).toContain("38 min y no más");
  });
  it("con un máximo muy corto el tope no crece: no promete que suba", () => {
    expect(capped(9, 9)).not.toContain("puedes llegar");
  });
});

describe("whyLines", () => {
  it("con razones: una línea por razón", () => {
    expect(whyLines([{ code: "spread" }, { code: "moderate" }], false, name)).toHaveLength(2);
  });
  it("invita a alargarla solo cuando corresponde", () => {
    const capped = { code: "capped", recentMaxMin: 35, durationMin: 35 } as const;
    const stretch = { code: "stretch", recentMaxMin: 45, maxMin: 49 } as const;
    expect(whyLines([capped], false, name)[0]).toContain("puedes llegar a 38");
    expect(whyLines([stretch], false, name)[0]).toContain("puedes llegar a 49 min");
    expect(whyLines([capped, stretch], false, name, false).join()).not.toContain("puedes llegar");
    const s = { status: "pending", date: "2026-12-22", intensity: "moderate" };
    expect(canStretchSession(s, "2026-12-22")).toBe(true);
    expect(canStretchSession({ ...s, intensity: "easy" }, "2026-12-22")).toBe(false);
    expect(canStretchSession({ ...s, status: "done" }, "2026-12-22")).toBe(false);
    expect(canStretchSession(s, "2026-12-23")).toBe(false);
  });
  it("editada por ti: lo dice, aunque llegaran razones", () => {
    expect(whyLines([{ code: "spread" }], true, name)).toEqual(["La editaste tú: el motor la conserva tal cual y no tiene razones propias."]);
  });
  it("plan anterior sin razones: no inventa", () => {
    expect(whyLines(null, false, name)[0]).toContain("plan anterior a las explicaciones");
  });

  it("músculos: descarta grupos que no existen, y la razón entera si no queda ninguno (ADR 0040)", () => {
    expect(parseReasons([{ code: "muscles", sportId: "swimming", groups: ["back", "x"] }])).toEqual([{ code: "muscles", sportId: "swimming", groups: ["back"] }]);
    expect(parseReasons([{ code: "muscles", sportId: "swimming", groups: ["x"] }])).toBeNull();
  });
});

describe("duraciones, exámenes y horarios (ADR 0037 y 0038)", () => {
  it("lee las razones nuevas y descarta un hueco imposible", () => {
    const raw = [{ code: "exam_week" }, { code: "fits", freeMin: 47 }, { code: "no_time", sportId: "swimming" }];
    expect(parseReasons(raw)).toEqual(raw);
    expect(parseReasons([{ code: "fits", freeMin: -1 }, { code: "no_time" }])).toBeNull();
  });
  it("las explica", () => {
    expect(reasonText({ code: "fits", freeMin: 47 }, name)).toContain("hueco libre más largo es de 47 min");
    expect(reasonText({ code: "no_time", sportId: "swimming" }, name)).toContain("así que va natación");
    expect(reasonText({ code: "exam_week" }, name)).toContain("hasta ese día el plan baja la carga");
  });
  it("el tope de natación es el suyo y no habla de 10%", () => {
    const text = reasonText({ code: "capped", recentMaxMin: 42, durationMin: 45 }, name, true, "swimming");
    expect(text).toContain("subir de a poco (47 min)");
    expect(text).not.toContain("10%");
  });
  it("un plan guardado con la regla anterior se explica con esa regla", () => {
    expect(reasonText({ code: "capped", recentMaxMin: 45, durationMin: 45 }, name, true, "swimming")).toContain("más de 10% (49 min)");
  });
  it("no invita a pasarse del hueco del día", () => {
    const text = (roomMin: number) => reasonText({ code: "capped", recentMaxMin: 45, durationMin: 45, roomMin }, name, true, "running");
    expect(text(47)).toContain("puedes llegar a 47");
    expect(text(45)).not.toContain("puedes llegar");
  });
  it("nunca invita a alargar un partido", () => {
    expect(reasonText({ code: "capped", recentMaxMin: 40, durationMin: 40 }, name, true, "tennis")).not.toContain("puedes llegar");
  });
});

describe("plan fijo (ADR 0047)", () => {
  it("lee sus razones y dice de qué día era la que se movió", () => {
    const raw = [{ code: "routine", sportId: "swimming" }, { code: "routine_moved", sportId: "swimming", weekday: 5 }, { code: "routine_moved", sportId: "swimming", weekday: 7 }];
    const reasons = parseReasons(raw)!;
    expect(reasons).toEqual(raw.slice(0, 2));
    expect(reasonText(reasons[0]!, name)).toBe("Natación es lo que tienes este día en tu plan fijo.");
    expect(reasonText(reasons[1]!, name)).toContain("natación de tu plan fijo que va los sábados");
  });
});
