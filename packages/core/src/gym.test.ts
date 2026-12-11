import { describe, expect, it } from "vitest";
import {
  bestWeights,
  cleanGymName,
  exerciseSuggestions,
  exerciseWorked,
  GYM_EXERCISES,
  GYM_LIMITS,
  gymRowVolume,
  gymVolume,
  validateGymRows,
  type DatedGymRow,
  type GymRow,
} from "./gym";
import * as core from "./index";
import { routeKey } from "./routes";

// Gimnasio, datos (ADR 0019 paso 4; investigación §6.2–6.3, F39–F43).
const row = (exercise: string, sets: number, reps: number, kg: number | null, extra: Partial<GymRow> = {}): GymRow => ({
  exercise,
  sets,
  reps,
  kg,
  ...extra,
});
const dated = (date: string, exercise: string, kg: number | null, sets = 3, reps = 10): DatedGymRow => ({
  date,
  exercise,
  sets,
  reps,
  kg,
});

describe("exports", () => {
  it("se exporta todo desde ./index", () => {
    expect(core.GYM_LIMITS).toBe(GYM_LIMITS);
    expect(core.GYM_EXERCISES).toBe(GYM_EXERCISES);
    expect(core.validateGymRows).toBe(validateGymRows);
    expect(core.gymRowVolume).toBe(gymRowVolume);
    expect(core.gymVolume).toBe(gymVolume);
    expect(core.bestWeights).toBe(bestWeights);
    expect(core.exerciseSuggestions).toBe(exerciseSuggestions);
    expect(core.exerciseWorked).toBe(exerciseWorked);
  });

  it("los límites son los acordados", () => {
    expect(GYM_LIMITS).toEqual({ MAX_ROWS: 30, MAX_NAME: 60, MAX_SETS: 20, MAX_REPS: 100, MAX_KG: 500, KG_STEP: 0.5 });
  });
});

describe("GYM_EXERCISES (catálogo común)", () => {
  const byName = (name: string) => GYM_EXERCISES.find((e) => e.name === name);

  it("tiene 15 ejercicios", () => {
    expect(GYM_EXERCISES).toHaveLength(15);
  });

  it("los ids son únicos y no vacíos", () => {
    const ids = GYM_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.trim().length).toBeGreaterThan(0);
  });

  it("los nombres son únicos aunque se normalicen (sin tildes ni mayúsculas)", () => {
    const keys = GYM_EXERCISES.map((e) => routeKey(e.name));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("los nombres ya vienen limpios y caben en el largo máximo", () => {
    for (const e of GYM_EXERCISES) {
      expect(e.name).toBe(e.name.replace(/\s+/g, " ").trim());
      expect([...e.name].length).toBeLessThanOrEqual(GYM_LIMITS.MAX_NAME);
    }
  });

  it.each([
    ["Press de banca", "F39", ["pectoral mayor", "tríceps", "deltoides anterior"]],
    ["Sentadilla", "F40", ["cuádriceps (sobre todo vasto medial)"]],
    ["Peso muerto", "F41", ["erectores espinales", "cuádriceps", "glúteo mayor e isquiotibiales (en menor medida)"]],
    ["Jalón al pecho", "F42", ["dorsal ancho", "bíceps", "trapecio medio y romboides"]],
    ["Remo sentado", "F42", ["dorsal ancho", "bíceps", "trapecio medio y romboides (más que en el jalón)"]],
    ["Hip thrust", "F43", ["glúteo mayor", "isquiotibiales"]],
  ])("«%s» muestra los músculos con su fuente %s", (name, source, muscles) => {
    const e = byName(name);
    expect(e).toBeDefined();
    expect(e!.worked).toEqual({ muscles, source });
  });

  it.each([
    "Press militar",
    "Curl de bíceps",
    "Extensión de tríceps",
    "Prensa de piernas",
    "Zancadas",
    "Dominadas",
    "Fondos",
    "Elevaciones laterales",
    "Abdominales",
  ])("«%s» está en la lista pero no muestra músculos (no tiene fuente)", (name) => {
    const e = byName(name);
    expect(e).toBeDefined();
    expect(e!.worked).toBeUndefined();
  });

  it("solo 6 ejercicios tienen músculos, y todos con fuente F39–F43", () => {
    const withWorked = GYM_EXERCISES.filter((e) => e.worked !== undefined);
    expect(withWorked).toHaveLength(6);
    for (const e of withWorked) {
      expect(["F39", "F40", "F41", "F42", "F43"]).toContain(e.worked!.source);
      expect(e.worked!.muscles.length).toBeGreaterThan(0);
    }
  });
});

describe("validateGymRows", () => {
  it("una sesión normal no tiene problemas", () => {
    expect(
      validateGymRows([
        row("Press de banca", 4, 8, 60),
        row("Sentadilla", 5, 5, 82.5),
        row("Dominadas", 3, 10, null),
        row("Mi ejercicio raro", 2, 15, 12),
      ]),
    ).toEqual([]);
  });

  it("sin filas es válido (la sesión se registra solo con su duración)", () => {
    expect(validateGymRows([])).toEqual([]);
  });

  it("acepta exactamente 30 filas", () => {
    const rows = Array.from({ length: 30 }, () => row("Sentadilla", 3, 10, 50));
    expect(validateGymRows(rows)).toEqual([]);
  });

  it("más de 30 filas avisa too_many_rows", () => {
    const rows = Array.from({ length: 31 }, () => row("Sentadilla", 3, 10, 50));
    expect(validateGymRows(rows)).toEqual([{ row: -1, code: "too_many_rows" }]);
  });

  it("más de 30 filas con filas malas igual incluye too_many_rows", () => {
    const rows = Array.from({ length: 31 }, () => row("", 0, 10, 50));
    expect(validateGymRows(rows)).toContainEqual({ row: -1, code: "too_many_rows" });
  });

  describe("nombre", () => {
    it("vacío o solo espacios es name_empty", () => {
      expect(validateGymRows([row("", 3, 10, 50)])).toEqual([{ row: 0, code: "name_empty" }]);
      expect(validateGymRows([row("   ", 3, 10, 50)])).toEqual([{ row: 0, code: "name_empty" }]);
    });

    it("acepta 60 caracteres y rechaza 61 (name_too_long)", () => {
      expect(validateGymRows([row("a".repeat(60), 3, 10, 50)])).toEqual([]);
      expect(validateGymRows([row("a".repeat(61), 3, 10, 50)])).toEqual([{ row: 0, code: "name_too_long" }]);
    });

    it("los espacios de los bordes no cuentan para el largo", () => {
      expect(validateGymRows([row(`   ${"a".repeat(60)}   `, 3, 10, 50)])).toEqual([]);
    });
  });

  describe("series", () => {
    it.each([1, 20])("acepta %d series", (sets) => {
      expect(validateGymRows([row("Sentadilla", sets, 10, 50)])).toEqual([]);
    });

    it.each([0, -1, 21, 2.5, Number.NaN, Number.POSITIVE_INFINITY])("rechaza %d series (sets_range)", (sets) => {
      expect(validateGymRows([row("Sentadilla", sets, 10, 50)])).toEqual([{ row: 0, code: "sets_range" }]);
    });
  });

  describe("repeticiones", () => {
    it.each([1, 100])("acepta %d repeticiones", (reps) => {
      expect(validateGymRows([row("Sentadilla", 3, reps, 50)])).toEqual([]);
    });

    it.each([0, -3, 101, 7.5, Number.NaN, Number.POSITIVE_INFINITY])("rechaza %d repeticiones (reps_range)", (reps) => {
      expect(validateGymRows([row("Sentadilla", 3, reps, 50)])).toEqual([{ row: 0, code: "reps_range" }]);
    });
  });

  describe("kg", () => {
    it("null (peso corporal) es válido", () => {
      expect(validateGymRows([row("Fondos", 3, 12, null)])).toEqual([]);
    });

    it.each([0.5, 1, 22.5, 499.5, 500])("acepta %s kg", (kg) => {
      expect(validateGymRows([row("Sentadilla", 3, 10, kg)])).toEqual([]);
    });

    it.each([0, -5, 500.5, 1000, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      "rechaza %s kg (kg_range)",
      (kg) => {
        expect(validateGymRows([row("Sentadilla", 3, 10, kg)])).toEqual([{ row: 0, code: "kg_range" }]);
      },
    );

    it.each([0.25, 22.3, 60.1, 99.75])("rechaza %s kg por no ser múltiplo de 0,5 (kg_step)", (kg) => {
      expect(validateGymRows([row("Sentadilla", 3, 10, kg)])).toEqual([{ row: 0, code: "kg_step" }]);
    });
  });

  it("informa cada fila con su índice, en orden", () => {
    expect(
      validateGymRows([
        row("Press de banca", 4, 8, 60),
        row("", 3, 10, 50),
        row("Sentadilla", 3, 10, 50),
        row("Peso muerto", 3, 0, 100),
        row("Hip thrust", 3, 10, 22.3),
      ]),
    ).toEqual([
      { row: 1, code: "name_empty" },
      { row: 3, code: "reps_range" },
      { row: 4, code: "kg_step" },
    ]);
  });

  it("una fila con varios problemas los informa todos", () => {
    const issues = validateGymRows([row("", 0, 0, 0)]);
    expect(issues).toHaveLength(4);
    expect(issues).toEqual(
      expect.arrayContaining([
        { row: 0, code: "name_empty" },
        { row: 0, code: "sets_range" },
        { row: 0, code: "reps_range" },
        { row: 0, code: "kg_range" },
      ]),
    );
  });
});

describe("gymRowVolume y gymVolume", () => {
  it("el volumen de una fila es series × repeticiones × kg", () => {
    expect(gymRowVolume(row("Press de banca", 4, 8, 60))).toBe(1920);
    expect(gymRowVolume(row("Sentadilla", 3, 10, 22.5))).toBe(675);
  });

  it("peso corporal (kg null) no suma volumen", () => {
    expect(gymRowVolume(row("Dominadas", 3, 10, null))).toBe(0);
  });

  it("el volumen de la sesión es la suma de las filas, ignorando las de peso corporal", () => {
    expect(
      gymVolume([row("Press de banca", 4, 8, 60), row("Dominadas", 3, 10, null), row("Sentadilla", 3, 10, 22.5)]),
    ).toBe(1920 + 675);
  });

  it("una pirámide (mismo ejercicio en varias filas) suma cada fila", () => {
    expect(
      gymVolume([row("Press de banca", 1, 10, 40), row("Press de banca", 1, 8, 50), row("Press de banca", 1, 6, 60)]),
    ).toBe(400 + 400 + 360);
  });

  it("sin filas el volumen es 0", () => {
    expect(gymVolume([])).toBe(0);
  });

  it("solo peso corporal da volumen 0", () => {
    expect(gymVolume([row("Dominadas", 3, 10, null), row("Fondos", 3, 12, null)])).toBe(0);
  });
});

describe("bestWeights", () => {
  it("sin registros no hay mejores pesos", () => {
    expect(bestWeights([])).toEqual([]);
  });

  it("toma el mayor kg de cada ejercicio con su fecha", () => {
    expect(
      bestWeights([
        dated("2026-11-01", "Press de banca", 50),
        dated("2026-11-08", "Press de banca", 60),
        dated("2026-11-15", "Press de banca", 55),
      ]),
    ).toEqual([{ key: routeKey("Press de banca"), exercise: "Press de banca", kg: 60, date: "2026-11-08" }]);
  });

  it("agrupa el mismo ejercicio escrito con otras mayúsculas, tildes o espacios", () => {
    const res = bestWeights([
      dated("2026-11-01", "press de banca", 50),
      dated("2026-11-08", "  PRESS  DE   BANCA ", 62.5),
      dated("2026-11-15", "Press de bánca", 55),
    ]);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({ key: "press de banca", exercise: "Press de banca", kg: 62.5, date: "2026-11-08" });
  });

  it("en empate se queda con la fecha más antigua (cuándo lo lograste)", () => {
    expect(
      bestWeights([
        dated("2026-11-20", "Sentadilla", 80),
        dated("2026-11-05", "Sentadilla", 80),
        dated("2026-11-12", "Sentadilla", 80),
      ]),
    ).toEqual([{ key: "sentadilla", exercise: "Sentadilla", kg: 80, date: "2026-11-05" }]);
  });

  it("ignora las filas de peso corporal al buscar el mejor peso", () => {
    expect(
      bestWeights([dated("2026-11-01", "Dominadas", 10), dated("2026-11-08", "Dominadas", null)]),
    ).toEqual([{ key: "dominadas", exercise: "Dominadas", kg: 10, date: "2026-11-01" }]);
  });

  it("un ejercicio hecho solo con peso corporal no aparece", () => {
    expect(bestWeights([dated("2026-11-01", "Fondos", null), dated("2026-11-08", "fondos", null)])).toEqual([]);
  });

  it("usa el nombre del catálogo cuando calza, aunque el usuario lo haya escrito distinto", () => {
    const res = bestWeights([dated("2026-11-01", "hip THRUST", 70)]);
    expect(res).toEqual([{ key: "hip thrust", exercise: "Hip thrust", kg: 70, date: "2026-11-01" }]);
  });

  it("fuera del catálogo usa el nombre escrito más reciente (sin espacios sobrantes en los bordes)", () => {
    const res = bestWeights([
      dated("2026-11-01", "curl martillo", 14),
      dated("2026-11-20", "  Curl Martillo ", 12),
      dated("2026-11-10", "CURL MARTILLO", 16),
    ]);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ key: "curl martillo", kg: 16, date: "2026-11-10" });
    expect(res[0]!.exercise.trim()).toBe("Curl Martillo");
  });

  it("ordena por kg descendente y luego por nombre", () => {
    const res = bestWeights([
      dated("2026-11-01", "Sentadilla", 80),
      dated("2026-11-01", "Press de banca", 60),
      dated("2026-11-01", "Peso muerto", 100),
      dated("2026-11-01", "Hip thrust", 60),
      dated("2026-11-01", "Curl de bíceps", 12.5),
    ]);
    expect(res.map((r) => [r.exercise, r.kg])).toEqual([
      ["Peso muerto", 100],
      ["Sentadilla", 80],
      ["Hip thrust", 60],
      ["Press de banca", 60],
      ["Curl de bíceps", 12.5],
    ]);
  });
});

describe("exerciseSuggestions", () => {
  const catalog = GYM_EXERCISES.map((e) => e.name);

  it("sin historial sugiere todo el catálogo en su orden", () => {
    expect(exerciseSuggestions([])).toEqual(catalog);
  });

  it("pone primero los ejercicios propios, del más reciente al más antiguo", () => {
    const res = exerciseSuggestions([
      { date: "2026-11-01", exercise: "Curl martillo" },
      { date: "2026-11-20", exercise: "Face pull" },
      { date: "2026-11-10", exercise: "Remo con mancuerna" },
    ]);
    expect(res).toEqual(["Face pull", "Remo con mancuerna", "Curl martillo", ...catalog]);
  });

  it("no repite un ejercicio propio y usa cómo lo escribió la vez más reciente (con trim)", () => {
    const res = exerciseSuggestions([
      { date: "2026-11-01", exercise: "face pull" },
      { date: "2026-11-20", exercise: "  Face Pull  " },
      { date: "2026-11-10", exercise: "FACE PULL" },
    ]);
    expect(res).toEqual(["Face Pull", ...catalog]);
  });

  it("los ejercicios del catálogo no se duplican aunque el usuario los escriba distinto", () => {
    const res = exerciseSuggestions([
      { date: "2026-11-20", exercise: "press de BANCA" },
      { date: "2026-11-10", exercise: "Sentadilla" },
    ]);
    expect(res).toEqual(catalog);
  });

  it("ignora nombres vacíos o solo espacios", () => {
    const res = exerciseSuggestions([
      { date: "2026-11-20", exercise: "" },
      { date: "2026-11-15", exercise: "   " },
      { date: "2026-11-10", exercise: "Face pull" },
    ]);
    expect(res).toEqual(["Face pull", ...catalog]);
    expect(res.every((s) => s.trim().length > 0)).toBe(true);
  });

  it("acepta filas completas del gimnasio como historial", () => {
    const res = exerciseSuggestions([dated("2026-11-20", "Face pull", 15), dated("2026-11-10", "Dominadas", null)]);
    expect(res).toEqual(["Face pull", ...catalog]);
  });
});

describe("exerciseWorked", () => {
  it("devuelve los músculos de un ejercicio con fuente", () => {
    expect(exerciseWorked("Press de banca")).toEqual({
      muscles: ["pectoral mayor", "tríceps", "deltoides anterior"],
      source: "F39",
    });
  });

  it("calza sin importar mayúsculas, tildes ni espacios", () => {
    expect(exerciseWorked("press DE BANCA ")).toEqual(exerciseWorked("Press de banca"));
    expect(exerciseWorked("  jalon   al pecho")).toEqual({
      muscles: ["dorsal ancho", "bíceps", "trapecio medio y romboides"],
      source: "F42",
    });
  });

  it("un ejercicio del catálogo sin fuente devuelve null", () => {
    expect(exerciseWorked("Dominadas")).toBeNull();
    expect(exerciseWorked("Press militar")).toBeNull();
  });

  it("un ejercicio escrito por el usuario devuelve null", () => {
    expect(exerciseWorked("Face pull")).toBeNull();
  });

  it("un nombre vacío devuelve null", () => {
    expect(exerciseWorked("")).toBeNull();
    expect(exerciseWorked("   ")).toBeNull();
  });
});

describe("gimnasio — bordes de la revisión", () => {
  it("los nombres se limpian igual que en la base: tabs, saltos y espacios dobles", () => {
    expect(cleanGymName("  Remo\t  con\nbarra ")).toBe("Remo con barra");
    expect(cleanGymName("Remo sentado")).toBe("Remo sentado");
    expect(validateGymRows([{ exercise: "\t \n", sets: 1, reps: 1, kg: null }])).toEqual([{ row: 0, code: "name_empty" }]);
  });

  it("el largo se cuenta en caracteres, no en unidades de UTF-16", () => {
    expect(validateGymRows([{ exercise: "💪".repeat(60), sets: 1, reps: 1, kg: null }])).toEqual([]);
    expect(validateGymRows([{ exercise: "💪".repeat(61), sets: 1, reps: 1, kg: null }])).toEqual([{ row: 0, code: "name_too_long" }]);
  });

  it("sugerencias: el nombre se guarda limpio y, con la misma fecha, vale el escrito después", () => {
    const s = exerciseSuggestions([
      { date: "2026-12-01", exercise: "curl  martillo" },
      { date: "2026-12-01", exercise: " Curl Martillo " },
    ]);
    expect(s[0]).toBe("Curl Martillo");
  });

  it("mejor peso: con la misma fecha, vale el nombre escrito después", () => {
    const res = bestWeights([
      { date: "2026-12-01", exercise: "remo T", sets: 3, reps: 8, kg: 30 },
      { date: "2026-12-01", exercise: "Remo T", sets: 3, reps: 8, kg: 30 },
    ]);
    expect(res).toEqual([{ key: "remo t", exercise: "Remo T", kg: 30, date: "2026-12-01" }]);
  });

  it("el catálogo no se puede modificar por accidente", () => {
    expect(Object.isFrozen(GYM_EXERCISES)).toBe(true);
    expect(Object.isFrozen(GYM_EXERCISES[0]!.worked!.muscles)).toBe(true);
  });
});
