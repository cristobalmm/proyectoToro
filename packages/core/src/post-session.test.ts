import { describe, expect, it } from "vitest";
import { postSessionCard, SPORT_WORKED, type PostSessionInput, type ProgressFact } from "./post-session";
import * as core from "./index";
import { addDays } from "./dates";
import type { SessionLog } from "./types";

// "Hoy" (fecha de la sesión recién registrada): miércoles 2026-12-09.
const S = "2026-12-09";
const daysAgo = (n: number) => addDays(S, -n);

const log = (date: string, sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
  ...extra,
});
const swim = (n: number, distanceM: number | undefined, durationMin: number): SessionLog =>
  log(daysAgo(n), "swimming", durationMin, distanceM === undefined ? {} : { distanceM });
const tennis = (n: number, durationMin: number): SessionLog => log(daysAgo(n), "tennis", durationMin, { intensity: "moderate" });

const input = (
  session: PostSessionInput["session"],
  history: SessionLog[] = [],
  weightKg: number | null = 70,
): PostSessionInput => ({ session, history, weightKg });

const kinds = (p: ProgressFact[]) => p.map((f) => f.kind);

describe("postSessionCard — exportación", () => {
  it("se re-exporta desde el índice del paquete", () => {
    expect(core.postSessionCard).toBe(postSessionCard);
    expect(core.SPORT_WORKED).toBe(SPORT_WORKED);
  });
});

describe("postSessionCard — datos básicos de la sesión", () => {
  it("copia deporte, duración y distancia de la sesión", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }));
    expect(card.sportId).toBe("swimming");
    expect(card.durationMin).toBe(30);
    expect(card.distanceM).toBe(1500);
  });

  it("deja la distancia en null si la sesión no la trae", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 60, intensity: "moderate" }));
    expect(card.distanceM).toBeNull();
  });

  it("calcula el ritmo de natación en segundos por 100 m (1500 m en 30 min = 120 s)", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }));
    expect(card.paceSecPer100m).toBe(120);
  });

  it("redondea el ritmo a segundos enteros (1100 m en 20 min ≈ 109 s)", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1100 }));
    expect(card.paceSecPer100m).toBe(109);
  });

  it("no muestra ritmo si la natación no trae distancia", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 45, intensity: "moderate" }));
    expect(card.paceSecPer100m).toBeNull();
  });

  it("no muestra ritmo si la distancia es imposible (más rápido que el récord mundial)", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 10000 }));
    expect(card.paceSecPer100m).toBeNull();
  });

  it("no muestra ritmo para deportes que no son natación", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 60, intensity: "hard" }));
    expect(card.paceSecPer100m).toBeNull();
  });
});

describe("postSessionCard — energía estimada", () => {
  it("reproduce el ejemplo de la investigación: 70 kg, 45 min de natación moderada ≈ 441 kcal", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 45, intensity: "moderate" }, [], 70));
    expect(card.energy).toEqual({ kind: "estimate", kcal: 441, met: 8.0, basis: "intensity" });
  });

  it("en natación con distancia usa la velocidad para el MET (base 'speed')", () => {
    // 1500 m / 30 min = 50 m/min → tramo MET 8,0; 8 × 3,5 × 70 / 200 × 30 = 294.
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500, intensity: "hard" }));
    expect(card.energy).toEqual({ kind: "estimate", kcal: 294, met: 8.0, basis: "speed" });
  });

  it("si la distancia es imposible, ignora la velocidad y usa la intensidad registrada", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 45, distanceM: 10000, intensity: "moderate" }));
    expect(card.energy).toEqual({ kind: "estimate", kcal: 441, met: 8.0, basis: "intensity" });
  });

  it("sin intensidad registrada usa el MET moderado por defecto (base 'default')", () => {
    // Tenis moderado 6,8 MET; 6,8 × 3,5 × 70 / 200 × 60 = 499,8 → 500.
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 60 }));
    expect(card.energy).toEqual({ kind: "estimate", kcal: 500, met: 6.8, basis: "default" });
  });

  it("entrega las kcal como número entero", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 37, intensity: "easy" }, [], 63.4));
    expect(card.energy.kind).toBe("estimate");
    if (card.energy.kind === "estimate") expect(Number.isInteger(card.energy.kcal)).toBe(true);
  });

  it("pide el peso si el deporte tiene MET pero no hay peso registrado", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 45, intensity: "moderate" }, [], null));
    expect(card.energy).toEqual({ kind: "needs_weight" });
  });

  it("pide el peso si el peso registrado no es plausible (10 kg)", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 60, intensity: "moderate" }, [], 10));
    expect(card.energy).toEqual({ kind: "needs_weight" });
  });

  it("pide el peso si el peso no es un número finito", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 60, intensity: "moderate" }, [], Number.NaN));
    expect(card.energy).toEqual({ kind: "needs_weight" });
  });

  it("marca la energía como no disponible para un deporte sin datos MET, aunque haya peso", () => {
    const card = postSessionCard(input({ date: S, sportId: "yoga", durationMin: 60, intensity: "easy" }, [], 70));
    expect(card.energy).toEqual({ kind: "unavailable" });
  });
});

describe("SPORT_WORKED — qué trabaja cada deporte", () => {
  const checkStructure = (sportId: string) => {
    const w = SPORT_WORKED[sportId];
    expect(w).toBeDefined();
    expect(w!.groups.length).toBeGreaterThanOrEqual(2);
    for (const g of w!.groups) {
      expect(g.label.trim().length).toBeGreaterThan(0);
      expect(g.muscles.length).toBeGreaterThan(0);
      for (const m of g.muscles) expect(m.trim().length).toBeGreaterThan(0);
    }
    expect(w!.sources.length).toBeGreaterThan(0);
    for (const s of w!.sources) expect(s).toMatch(/^F\d+$/);
  };

  it("natación tiene al menos dos grupos con músculos y fuentes citadas", () => {
    checkStructure("swimming");
  });

  it("natación incluye una advertencia (la investigación se concentró en los brazos)", () => {
    expect(SPORT_WORKED.swimming!.caveat).not.toBeNull();
    expect(SPORT_WORKED.swimming!.caveat!.trim().length).toBeGreaterThan(0);
  });

  it("tenis tiene al menos dos grupos con músculos y fuentes citadas", () => {
    checkStructure("tennis");
  });

  it("la tarjeta incluye lo que trabaja el deporte de la sesión", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }));
    expect(card.worked).toEqual(SPORT_WORKED.swimming);
  });

  it("un deporte sin información deja 'worked' en null", () => {
    expect(SPORT_WORKED["yoga"]).toBeUndefined();
    const card = postSessionCard(input({ date: S, sportId: "yoga", durationMin: 60 }));
    expect(card.worked).toBeNull();
  });
});

describe("postSessionCard — progreso: primera sesión del deporte", () => {
  it("sin historial, el único dato es 'primera sesión de este deporte'", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }));
    expect(card.progress).toEqual([{ kind: "first_of_sport" }]);
  });

  it("si solo hay registros de otros deportes, también es la primera", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [tennis(1, 60), tennis(3, 60), tennis(5, 60)]),
    );
    expect(card.progress).toEqual([{ kind: "first_of_sport" }]);
  });

  it("los registros inválidos del mismo deporte no cuentan como sesiones previas", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [swim(2, 1000, 0), swim(4, 1000, 700), swim(6, 1000, Number.NaN)]),
    );
    expect(card.progress).toEqual([{ kind: "first_of_sport" }]);
  });

  it("los registros del mismo día no cuentan como previos (la tarjeta no se compara consigo misma)", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [log(S, "swimming", 30, { distanceM: 1500 })]),
    );
    expect(card.progress).toEqual([{ kind: "first_of_sport" }]);
  });

  it("los registros con fecha futura no cuentan como previos", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "tennis", durationMin: 60 }, [log(addDays(S, 1), "tennis", 60), log(addDays(S, 3), "tennis", 60)]),
    );
    expect(card.progress).toEqual([{ kind: "first_of_sport" }]);
  });

  it("no es la primera si hay una sesión válida antigua del deporte (aunque no dé para comparar)", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [swim(200, 1000, 20)]));
    expect(card.progress).toEqual([]);
  });
});

describe("postSessionCard — progreso: ritmo vs. sesiones recientes", () => {
  it("compara con las nadadas recientes: tiempo total / distancia total (delta negativo = más rápido)", () => {
    // Recientes: 1000 m/20 min y 1000 m/22 min → 42 min / 2000 m = 126 s/100 m. Hoy 120 → −6.
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [swim(3, 1000, 20), swim(7, 1000, 22)]),
    );
    expect(card.progress).toEqual([{ kind: "pace_vs_recent", deltaSec: -6, recentSecPer100m: 126, sessions: 2 }]);
  });

  it("con exactamente 2 nadadas previas con ritmo ya compara", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1000 }, [swim(1, 1000, 20), swim(2, 1000, 20)]),
    );
    expect(card.progress).toEqual([{ kind: "pace_vs_recent", deltaSec: 0, recentSecPer100m: 120, sessions: 2 }]);
  });

  it("con una sola nadada previa no compara el ritmo", () => {
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [swim(3, 1000, 20)]));
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
    expect(kinds(card.progress)).not.toContain("first_of_sport");
  });

  it("usa solo las 3 nadadas más recientes y muestra el delta aunque hoy fuera más lento", () => {
    // Las 3 más recientes van a 120 s/100 m; la de hace 10 días (240 s) queda fuera. Hoy 1000 m/21 min = 126 → +6.
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 21, distanceM: 1000 }, [
        swim(10, 1000, 40),
        swim(3, 1000, 20),
        swim(1, 1000, 20),
        swim(2, 1000, 20),
      ]),
    );
    expect(card.progress).toContainEqual({ kind: "pace_vs_recent", deltaSec: 6, recentSecPer100m: 120, sessions: 3 });
  });

  it("incluye una nadada de hace exactamente 56 días", () => {
    // Hace 10 días: 1000/20; hace 56: 1000/24 → 44 min / 2000 m = 132. Hoy 120 → −12.
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1000 }, [swim(10, 1000, 20), swim(56, 1000, 24)]),
    );
    expect(card.progress).toEqual([{ kind: "pace_vs_recent", deltaSec: -12, recentSecPer100m: 132, sessions: 2 }]);
  });

  it("excluye una nadada de hace 57 días", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1000 }, [swim(10, 1000, 20), swim(57, 1000, 24)]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });

  it("ignora las nadadas del mismo día al comparar el ritmo", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1000 }, [swim(5, 1000, 20), log(S, "swimming", 30, { distanceM: 1000 })]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });

  it("ignora las nadadas previas con distancia imposible", () => {
    // 10000 m en 20 min = 500 m/min: error de ingreso, no cuenta para el ritmo.
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1000 }, [swim(3, 1000, 20), swim(5, 10000, 20)]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });

  it("ignora las nadadas previas sin distancia", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 1000 }, [swim(3, 1000, 20), swim(5, undefined, 40)]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });

  it("no compara ritmo si la sesión de hoy no tiene distancia", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 45, intensity: "moderate" }, [swim(1, 1000, 20), swim(2, 1000, 20)]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });

  it("no compara ritmo si la distancia de hoy es imposible", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 20, distanceM: 10000 }, [swim(1, 1000, 20), swim(2, 1000, 20)]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });

  it("nunca compara ritmo en tenis", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "tennis", durationMin: 60, distanceM: 1000 }, [tennis(1, 60), tennis(2, 60), tennis(3, 60)]),
    );
    expect(kinds(card.progress)).not.toContain("pace_vs_recent");
  });
});

describe("postSessionCard — progreso: la más larga de los últimos 28 días", () => {
  it("natación con distancia: es la más larga si supera a todas las previas → ritmo primero y luego distancia", () => {
    // Previas: 1000/20, 1200/25, 800/16 → 61 min / 3000 m = 122. Hoy 1500/30 = 120 → −2.
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [swim(2, 1000, 20), swim(5, 1200, 25), swim(9, 800, 16)]),
    );
    expect(card.progress).toEqual([
      { kind: "pace_vs_recent", deltaSec: -2, recentSecPer100m: 122, sessions: 3 },
      { kind: "longest_in_28d", metric: "distance", value: 1500 },
    ]);
  });

  it("un empate con la distancia máxima previa no cuenta como 'la más larga'", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1200 }, [swim(2, 1000, 20), swim(5, 1200, 25), swim(9, 800, 16)]),
    );
    expect(kinds(card.progress)).not.toContain("longest_in_28d");
  });

  it("natación con distancia: no usa la distancia si hay menos de 3 previas con distancia", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 1500 }, [swim(2, 1000, 20), swim(5, 1200, 25), swim(9, undefined, 16)]),
    );
    expect(card.progress).not.toContainEqual(expect.objectContaining({ kind: "longest_in_28d", metric: "distance" }));
  });

  it("natación sin distancia: compara la duración", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "swimming", durationMin: 40, intensity: "moderate" }, [swim(2, 1000, 20), swim(5, 1200, 25), swim(9, 800, 16)]),
    );
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 40 }]);
  });

  it("tenis: es la más larga por duración si supera a todas las previas", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 90 }, [tennis(1, 60), tennis(4, 75), tennis(8, 60)]));
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 90 }]);
  });

  it("tenis: un empate con la duración máxima previa no cuenta", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 75 }, [tennis(1, 60), tennis(4, 75), tennis(8, 60)]));
    expect(card.progress).toEqual([]);
  });

  it("con solo 2 sesiones previas en 28 días no declara 'la más larga'", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 120 }, [tennis(1, 60), tennis(4, 75)]));
    expect(card.progress).toEqual([]);
  });

  it("incluye una sesión de hace exactamente 28 días", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 90 }, [tennis(1, 60), tennis(4, 75), tennis(28, 60)]));
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 90 }]);
  });

  it("excluye una sesión de hace 29 días (quedan solo 2 en la ventana)", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 90 }, [tennis(1, 60), tennis(4, 75), tennis(29, 60)]));
    expect(card.progress).toEqual([]);
  });

  it("una sesión previa más larga fuera de los 28 días no impide ser la más larga", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "tennis", durationMin: 90 }, [tennis(1, 60), tennis(4, 75), tennis(8, 60), tennis(40, 180)]),
    );
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 90 }]);
  });

  it("los registros inválidos (p. ej. 700 min) no cuentan como previos", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "tennis", durationMin: 90 }, [tennis(1, 60), tennis(4, 75), tennis(8, 60), tennis(2, 700)]),
    );
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 90 }]);
  });

  it("las sesiones del mismo día no cuentan como previas", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "tennis", durationMin: 90 }, [tennis(1, 60), tennis(4, 75), tennis(8, 60), log(S, "tennis", 120)]),
    );
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 90 }]);
  });

  it("solo compara con sesiones del mismo deporte", () => {
    const card = postSessionCard(
      input({ date: S, sportId: "tennis", durationMin: 90 }, [
        tennis(1, 60),
        tennis(4, 75),
        tennis(8, 60),
        log(daysAgo(3), "running", 150),
        swim(2, undefined, 120),
      ]),
    );
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 90 }]);
  });
});

describe("postSessionCard — límites del progreso", () => {
  it("nunca entrega más de 2 datos de progreso", () => {
    const history = [swim(1, 1000, 20), swim(2, 1000, 20), swim(3, 1000, 20), swim(4, 1000, 20), swim(5, 1000, 20)];
    const card = postSessionCard(input({ date: S, sportId: "swimming", durationMin: 30, distanceM: 2000 }, history));
    expect(card.progress.length).toBeLessThanOrEqual(2);
  });

  it("'primera sesión' nunca aparece junto a otros datos", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 600 }));
    expect(card.progress).toEqual([{ kind: "first_of_sport" }]);
  });
});

describe("postSessionCard — sesión inválida", () => {
  const history = [swim(1, 1000, 20), swim(2, 1000, 20), swim(3, 1000, 20)];

  it.each([
    ["duración 0", 0],
    ["duración negativa", -5],
    ["más de 600 minutos", 601],
    ["duración NaN", Number.NaN],
    ["duración infinita", Number.POSITIVE_INFINITY],
  ])("con %s no falla: energía no disponible y sin datos de progreso", (_label, durationMin) => {
    let card: ReturnType<typeof postSessionCard> | undefined;
    expect(() => {
      card = postSessionCard(input({ date: S, sportId: "swimming", durationMin, distanceM: 1000, intensity: "moderate" }, history, 70));
    }).not.toThrow();
    expect(card!.energy).toEqual({ kind: "unavailable" });
    expect(card!.progress).toEqual([]);
  });

  it("una sesión inválida sin historial tampoco se declara 'primera sesión'", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 0 }));
    expect(card.progress).toEqual([]);
  });

  it("600 minutos sigue siendo una sesión válida", () => {
    const card = postSessionCard(input({ date: S, sportId: "tennis", durationMin: 600, intensity: "easy" }, [], 70));
    expect(card.energy.kind).toBe("estimate");
  });
});

describe("postSessionCard — el delta de ritmo calza con los números que se muestran", () => {
  it("usa los ritmos ya redondeados (hoy 180,4 s y reciente 185,6 s → 180 vs 186 → −6)", () => {
    // Hoy: 1000 m en 30,0667 min ≈ 180,4 s/100 m. Antes: dos nadadas que suman 185,6 s/100 m.
    const card = postSessionCard({
      session: { date: "2026-12-09", sportId: "swimming", durationMin: 30.0667, distanceM: 1000 },
      history: [
        { date: "2026-12-02", sportId: "swimming", durationMin: 30.9333, distanceM: 1000, source: "tap" },
        { date: "2026-12-04", sportId: "swimming", durationMin: 30.9333, distanceM: 1000, source: "tap" },
      ],
      weightKg: null,
    });
    const fact = card.progress.find((p) => p.kind === "pace_vs_recent");
    expect(card.paceSecPer100m).toBe(180);
    expect(fact).toMatchObject({ recentSecPer100m: 186, deltaSec: -6 });
  });
});

describe("postSessionCard — comparación de ruta (trekking)", () => {
  const manquehue = (n: number, durationMin: number): SessionLog =>
    log(daysAgo(n), "hiking", durationMin, { routeName: "Cerro Manquehue" });

  it("trekking con nombre y subidas previas compara contra tu mejor tiempo (150, 142, 160; hoy 130 → −12)", () => {
    const card = postSessionCard({
      session: { date: S, sportId: "hiking", durationMin: 130, routeName: "  Cerro   Manquehue " },
      history: [],
      routeLogs: [manquehue(30, 150), manquehue(20, 142), manquehue(10, 160)],
      weightKg: 70,
    });
    expect(card.route).toEqual({ kind: "vs_best", name: "Cerro Manquehue", bestMin: 142, deltaMin: -12, comparable: 3, assumed: true });
  });

  it("trekking con nombre y sin routeLogs es la primera vez en esa ruta", () => {
    const card = postSessionCard(input({ date: S, sportId: "hiking", durationMin: 130, routeName: "Cerro Manquehue" }));
    expect(card.route).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("natación no tiene comparación de ruta aunque traiga nombre", () => {
    const card = postSessionCard({
      session: { date: S, sportId: "swimming", durationMin: 30, distanceM: 1500, routeName: "Cerro Manquehue" },
      history: [],
      routeLogs: [log(daysAgo(7), "swimming", 30, { routeName: "Cerro Manquehue" })],
      weightKg: 70,
    });
    expect(card.route).toBeNull();
  });

  it("trekking sin nombre de ruta no tiene comparación", () => {
    const card = postSessionCard({
      session: { date: S, sportId: "hiking", durationMin: 130 },
      history: [],
      routeLogs: [manquehue(10, 150)],
      weightKg: 70,
    });
    expect(card.route).toBeNull();
  });

  it("usa solo routeLogs: las caminatas de history no se comparan por ruta", () => {
    const card = postSessionCard({
      session: { date: S, sportId: "hiking", durationMin: 130, routeName: "Cerro Manquehue" },
      history: [manquehue(30, 150), manquehue(20, 142)],
      weightKg: 70,
    });
    expect(card.route).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("la ruta no cuenta entre los datos de progreso ni los reemplaza", () => {
    const history = [manquehue(1, 60), manquehue(2, 60), manquehue(3, 60)];
    const card = postSessionCard({
      session: { date: S, sportId: "hiking", durationMin: 130, routeName: "Cerro Manquehue" },
      history,
      routeLogs: history,
      weightKg: 70,
    });
    expect(card.progress).toEqual([{ kind: "longest_in_28d", metric: "duration", value: 130 }]);
    expect(card.route).toMatchObject({ kind: "vs_best", bestMin: 60, comparable: 3 });
  });

  it("la ruta no depende del peso", () => {
    const card = postSessionCard({
      session: { date: S, sportId: "hiking", durationMin: 130, routeName: "Cerro Manquehue" },
      history: [],
      routeLogs: [manquehue(10, 140)],
      weightKg: null,
    });
    expect(card.energy).toEqual({ kind: "needs_weight" });
    expect(card.route).toMatchObject({ kind: "vs_best", bestMin: 140, deltaMin: -10 });
  });

  it("una sesión de trekking inválida no tiene comparación de ruta", () => {
    const card = postSessionCard({
      session: { date: S, sportId: "hiking", durationMin: 0, routeName: "Cerro Manquehue" },
      history: [],
      routeLogs: [manquehue(10, 140)],
      weightKg: 70,
    });
    expect(card.route).toBeNull();
  });
});
