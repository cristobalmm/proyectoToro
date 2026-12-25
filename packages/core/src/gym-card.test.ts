import { describe, expect, it } from "vitest";
import { gymSessionFact, gymWeekCounts, gymWeekVolume, type GymSession, type GymSessionFact } from "./gym-card";
import { exerciseWorked, gymVolume, type GymRow } from "./gym";
import * as core from "./index";

// Gimnasio, tarjeta y lámina (ADR 0019 paso 5b).
// "Hoy" de ejemplo: jueves 2026-12-10; la semana parte el lunes 2026-12-07.
const MON = "2026-12-07";
const TODAY = "2026-12-10";

const row = (exercise: string, kg: number | null, sets = 3, reps = 10): GymRow => ({ exercise, sets, reps, kg });
const session = (logId: string, date: string, rows: GymRow[]): GymSession => ({ logId, date, rows });
/** Sesión con una sola fila de volumen exacto (1 serie × 1 repetición × `volume` kg). */
const vol = (date: string, volume: number): { date: string; rows: GymRow[] } => ({ date, rows: [row("Press de banca", volume, 1, 1)] });

const worked = (exercise: string) => {
  const w = exerciseWorked(exercise)!;
  return { exercise, muscles: w.muscles, source: w.source };
};

describe("exports", () => {
  it("gymSessionFact y gymWeekVolume se exportan desde ./index", () => {
    expect(core.gymSessionFact).toBe(gymSessionFact);
    expect(core.gymWeekVolume).toBe(gymWeekVolume);
  });
});

describe("gymSessionFact — caso normal", () => {
  it("entrega volumen, sesión anterior, nuevos mejores pesos y músculos con fuente", () => {
    const current = session("now", TODAY, [
      row("Press de banca", 60), // 1800
      row("Sentadilla", 80, 3, 8), // 1920
      row("Curl de bíceps", 12.5, 3, 12), // 450
    ]);
    const history = [
      session("a", "2026-12-03", [
        row("Press de banca", 55), // 1650
        row("Sentadilla", 80, 3, 8), // 1920
        row("Curl de bíceps", 12.5, 3, 12), // 450
      ]),
    ];
    const expected: GymSessionFact = {
      volume: 4170,
      bodyweightRows: 0,
      previous: { date: "2026-12-03", volume: 4020, sessions: 1 },
      newBests: [{ exercise: "Press de banca", kg: 60, previousKg: 55 }],
      firstWithWeight: [],
      // Curl de bíceps también tiene fuente desde el ADR 0039 (F61).
      worked: [worked("Press de banca"), worked("Sentadilla"), worked("Curl de bíceps")],
    };
    expect(gymSessionFact(current, history)).toEqual(expected);
  });

  it("el volumen es exactamente gymVolume de las filas de la sesión", () => {
    const rows = [row("Press de banca", 22.5, 4, 8), row("Dominadas", null, 3, 6), row("Remo sentado", 40, 3, 12)];
    expect(gymSessionFact(session("now", TODAY, rows), []).volume).toBe(gymVolume(rows));
  });

  it("no modifica la sesión ni el historial", () => {
    const current = Object.freeze(session("now", TODAY, [Object.freeze(row("Press de banca", 60))]));
    const history = Object.freeze([Object.freeze(session("a", "2026-12-03", [Object.freeze(row("Press de banca", 55))]))]);
    expect(() => gymSessionFact(current as GymSession, history as GymSession[])).not.toThrow();
  });
});

describe("gymSessionFact — mejores pesos", () => {
  it("un empate con el mejor peso previo no es un nuevo récord", () => {
    const current = session("now", TODAY, [row("Sentadilla", 80)]);
    const history = [session("a", "2026-12-03", [row("Sentadilla", 80)])];
    const fact = gymSessionFact(current, history);
    expect(fact.newBests).toEqual([]);
    expect(fact.firstWithWeight).toEqual([]);
  });

  it("compara con el mejor peso de todo el historial, no solo con la sesión anterior", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [
      session("old", "2026-11-01", [row("Press de banca", 70)]),
      session("a", "2026-12-03", [row("Press de banca", 55)]),
    ];
    expect(gymSessionFact(current, history).newBests).toEqual([]);
  });

  it("previousKg es el mejor kg previo aunque no sea el último", () => {
    const current = session("now", TODAY, [row("Press de banca", 75)]);
    const history = [
      session("old", "2026-11-01", [row("Press de banca", 70)]),
      session("a", "2026-12-03", [row("Press de banca", 55)]),
    ];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Press de banca", kg: 75, previousKg: 70 }]);
  });

  it("pirámide: el mismo ejercicio en varias filas cuenta una vez, con el kg máximo de la sesión", () => {
    const current = session("now", TODAY, [row("Press de banca", 40), row("Press de banca", 50), row("Press de banca", 45)]);
    const history = [session("a", "2026-12-03", [row("Press de banca", 45)])];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Press de banca", kg: 50, previousKg: 45 }]);
  });

  it("pirámide cuyo máximo empata el mejor previo: no hay récord aunque otras filas no lo alcancen", () => {
    const current = session("now", TODAY, [row("Press de banca", 40), row("Press de banca", 50), row("Press de banca", 45)]);
    const history = [session("a", "2026-12-03", [row("Press de banca", 50)])];
    expect(gymSessionFact(current, history).newBests).toEqual([]);
  });

  it("medio kilo más ya es un nuevo mejor peso", () => {
    const current = session("now", TODAY, [row("Curl de bíceps", 12.5)]);
    const history = [session("a", "2026-12-03", [row("Curl de bíceps", 12)])];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Curl de bíceps", kg: 12.5, previousKg: 12 }]);
  });

  it("compara nombres sin importar mayúsculas, tildes ni espacios; usa el nombre del catálogo si calza", () => {
    const current = session("now", TODAY, [row("  PRESS  de bánca ", 60)]);
    const history = [session("a", "2026-12-03", [row("press de BANCA", 55)])];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Press de banca", kg: 60, previousKg: 55 }]);
  });

  it("un ejercicio fuera del catálogo se nombra como lo escribiste en esta sesión, limpio", () => {
    const current = session("now", TODAY, [row("  Remo con   Mancuérna ", 22)]);
    const history = [session("a", "2026-12-03", [row("remo con mancuerna", 20)])];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Remo con Mancuérna", kg: 22, previousKg: 20 }]);
  });

  it("los nuevos mejores pesos van en el orden en que aparecen los ejercicios en la sesión, sin repetir", () => {
    const current = session("now", TODAY, [
      row("Remo con mancuerna", 30),
      row("Sentadilla", 100),
      row("Press de banca", 60),
      row("Remo con mancuerna", 35),
    ]);
    const history = [
      session("a", "2026-12-03", [row("Press de banca", 55), row("Sentadilla", 90), row("Remo con mancuerna", 25)]),
    ];
    expect(gymSessionFact(current, history).newBests).toEqual([
      { exercise: "Remo con mancuerna", kg: 35, previousKg: 25 },
      { exercise: "Sentadilla", kg: 100, previousKg: 90 },
      { exercise: "Press de banca", kg: 60, previousKg: 55 },
    ]);
  });

  it("un ejercicio que bajó de peso no aparece en ninguna lista de pesos", () => {
    const current = session("now", TODAY, [row("Sentadilla", 70)]);
    const history = [session("a", "2026-12-03", [row("Sentadilla", 80)])];
    const fact = gymSessionFact(current, history);
    expect(fact.newBests).toEqual([]);
    expect(fact.firstWithWeight).toEqual([]);
  });
});

describe("gymSessionFact — primera vez con peso", () => {
  it("un ejercicio con kg sin ningún kg previo va a firstWithWeight y no a newBests", () => {
    const current = session("now", TODAY, [row("Dominadas", 10, 3, 6), row("Press de banca", 60)]);
    const history = [
      session("a", "2026-12-03", [row("Dominadas", null, 3, 8), row("Press de banca", 55)]), // dominadas solo con peso corporal
    ];
    const fact = gymSessionFact(current, history);
    expect(fact.firstWithWeight).toEqual(["Dominadas"]);
    expect(fact.newBests).toEqual([{ exercise: "Press de banca", kg: 60, previousKg: 55 }]);
  });

  it("un ejercicio nunca hecho, con peso, también es primera vez con peso", () => {
    const current = session("now", TODAY, [row("Press de banca", 60), row("Hip thrust", 80)]);
    const history = [session("a", "2026-12-03", [row("Press de banca", 60)])];
    expect(gymSessionFact(current, history).firstWithWeight).toEqual(["Hip thrust"]);
  });

  it("firstWithWeight no repite ejercicios, respeta el orden de aparición y usa nombres del catálogo o limpios", () => {
    const current = session("now", TODAY, [
      row("  face  pull ", 15),
      row("hip THRUST", 60),
      row("face pull", 17.5),
      row("Hip thrust", 70),
    ]);
    expect(gymSessionFact(current, []).firstWithWeight).toEqual(["face pull", "Hip thrust"]);
  });

  it("filas con peso corporal de la sesión no cuentan como primera vez con peso", () => {
    const current = session("now", TODAY, [row("Dominadas", null, 3, 8)]);
    expect(gymSessionFact(current, []).firstWithWeight).toEqual([]);
  });
});

describe("gymSessionFact — peso corporal", () => {
  it("una sesión solo con peso corporal: volumen 0, sin anterior, sin récords; los músculos con fuente sí aparecen", () => {
    const current = session("now", TODAY, [row("Sentadilla", null, 3, 20), row("Dominadas", null, 3, 8), row("Fondos", null)]);
    const history = [session("a", "2026-12-03", [row("Sentadilla", 80), row("Press de banca", 60)])];
    expect(gymSessionFact(current, history)).toEqual({
      volume: 0,
      bodyweightRows: 3,
      previous: null,
      newBests: [],
      firstWithWeight: [],
      worked: [worked("Sentadilla"), worked("Dominadas"), worked("Fondos")],
    });
  });

  it("cuenta las filas con peso corporal aunque el ejercicio también tenga filas con kg", () => {
    const current = session("now", TODAY, [row("Sentadilla", null, 2, 15), row("Sentadilla", 60), row("Dominadas", null)]);
    const fact = gymSessionFact(current, []);
    expect(fact.bodyweightRows).toBe(2);
    expect(fact.volume).toBe(1800);
    expect(fact.firstWithWeight).toEqual(["Sentadilla"]);
  });

  it("filas previas con peso corporal no fijan un mejor peso", () => {
    const current = session("now", TODAY, [row("Sentadilla", 20)]);
    const history = [session("a", "2026-12-03", [row("Sentadilla", null, 5, 20)])];
    const fact = gymSessionFact(current, history);
    expect(fact.newBests).toEqual([]);
    expect(fact.firstWithWeight).toEqual(["Sentadilla"]);
  });
});

describe("gymSessionFact — sesión anterior", () => {
  it("es la sesión más reciente con volumen > 0 y fecha estrictamente anterior", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [
      session("a", "2026-11-26", [row("Press de banca", 50)]), // 1500
      session("b", "2026-12-03", [row("Press de banca", 55)]), // 1650: la buscada
      session("c", "2026-12-08", [row("Dominadas", null)]), // solo peso corporal: volumen 0
      session("d", "2026-12-09", []), // solo duración: volumen 0
      session("now", TODAY, [row("Press de banca", 60)]), // la propia sesión
      session("same-day", TODAY, [row("Press de banca", 100)]), // otra sesión del mismo día
      session("later", "2026-12-12", [row("Press de banca", 90)]), // posterior
    ];
    expect(gymSessionFact(current, history).previous).toEqual({ date: "2026-12-03", volume: 1650, sessions: 1 });
  });

  it("no depende del orden del historial", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [
      session("b", "2026-12-03", [row("Press de banca", 55)]),
      session("later", "2026-12-12", [row("Press de banca", 90)]),
      session("a", "2026-11-26", [row("Press de banca", 50)]),
    ];
    expect(gymSessionFact(current, history).previous).toEqual({ date: "2026-12-03", volume: 1650, sessions: 1 });
  });

  it("es null si no hay sesiones anteriores con volumen", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [session("a", "2026-12-03", [row("Dominadas", null)]), session("b", "2026-12-05", [])];
    expect(gymSessionFact(current, history).previous).toBeNull();
  });

  it("es null si la sesión actual tiene volumen 0, aunque haya anteriores con volumen", () => {
    const current = session("now", TODAY, []);
    const history = [session("a", "2026-12-03", [row("Press de banca", 55)])];
    expect(gymSessionFact(current, history).previous).toBeNull();
  });
});

describe("gymSessionFact — sesiones del mismo día y posteriores", () => {
  // Decisión (honestidad): una sesión del mismo día con más kg impide decir "nuevo mejor peso".
  it("para los mejores pesos cuentan las sesiones del mismo día; no la propia ni las posteriores", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [
      session("a", "2026-12-03", [row("Press de banca", 55)]),
      session("now", TODAY, [row("Press de banca", 60)]),
      session("later", "2026-12-12", [row("Press de banca", 100)]),
    ];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Press de banca", kg: 60, previousKg: 55 }]);
    const withMorning = [...history, session("morning", TODAY, [row("Press de banca", 80)])];
    expect(gymSessionFact(current, withMorning).newBests).toEqual([]);
  });

  it("primera vez repartida en dos sesiones del mismo día: ninguna es récord, las dos son primera vez", () => {
    const a = session("a", TODAY, [row("Press de banca", 60)]);
    const b = session("b", TODAY, [row("Press de banca", 50)]);
    for (const [cur, other] of [[a, b], [b, a]] as const) {
      const fact = gymSessionFact(cur, [other]);
      expect(fact.newBests).toEqual([]);
      expect(fact.firstWithWeight).toEqual(["Press de banca"]);
      expect(fact.previous).toBeNull();
    }
  });

  it("con historial de días anteriores, 'antes' es el mejor de esos días, no el de la otra sesión del día", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [session("a", "2026-12-03", [row("Press de banca", 55)]), session("other", TODAY, [row("Press de banca", 58)])];
    expect(gymSessionFact(current, history).newBests).toEqual([{ exercise: "Press de banca", kg: 60, previousKg: 55 }]);
    const tied = [history[0]!, session("other", TODAY, [row("Press de banca", 60)])];
    expect(gymSessionFact(current, tied).newBests).toEqual([]);
  });

  it("la propia sesión se excluye por su id aunque el historial la tenga con otra fecha", () => {
    const current = session("now", TODAY, [row("Press de banca", 60)]);
    const history = [session("now", "2026-12-03", [row("Press de banca", 60)])];
    const fact = gymSessionFact(current, history);
    expect(fact.previous).toBeNull();
    expect(fact.firstWithWeight).toEqual(["Press de banca"]);
  });
});

describe("gymSessionFact — sin historial e historial cortado", () => {
  it("sin historial: todo ejercicio con peso es primera vez con peso; no hay récords ni sesión anterior", () => {
    const current = session("now", TODAY, [row("Press de banca", 60), row("Sentadilla", 80), row("Dominadas", null)]);
    expect(gymSessionFact(current, [])).toEqual({
      volume: 4200,
      bodyweightRows: 1,
      previous: null,
      newBests: [],
      firstWithWeight: ["Press de banca", "Sentadilla"],
      worked: [worked("Press de banca"), worked("Sentadilla"), worked("Dominadas")],
    });
  });

  it("historial cortado: no afirma récords ni primeras veces, pero sí calcula la sesión anterior", () => {
    const current = session("now", TODAY, [row("Press de banca", 60), row("Hip thrust", 80)]);
    const history = [session("a", "2026-12-03", [row("Press de banca", 55)])];
    expect(gymSessionFact(current, history, { historyComplete: false })).toEqual({
      volume: 1800 + 2400,
      bodyweightRows: 0,
      previous: { date: "2026-12-03", volume: 1650, sessions: 1 },
      newBests: [],
      firstWithWeight: [],
      worked: [worked("Press de banca"), worked("Hip thrust")],
    });
  });

  it("historyComplete true se comporta igual que sin opciones", () => {
    const current = session("now", TODAY, [row("Press de banca", 60), row("Hip thrust", 80)]);
    const history = [session("a", "2026-12-03", [row("Press de banca", 55)])];
    expect(gymSessionFact(current, history, { historyComplete: true })).toEqual(gymSessionFact(current, history));
    expect(gymSessionFact(current, history, {})).toEqual(gymSessionFact(current, history));
  });
});

describe("gymSessionFact — músculos (solo ejercicios con fuente)", () => {
  it("lista los ejercicios con fuente sin repetir, en orden de aparición y con el nombre del catálogo", () => {
    const current = session("now", TODAY, [
      row("hip THRUST", 60),
      row("Curl de bíceps", 10),
      row("Remo con mancuerna", 20), // fuera del catálogo
      row("jalon al pecho", 45),
      row("Hip thrust", 70),
      row("Peso muerto", null, 3, 5), // con peso corporal igual dice qué trabaja
    ]);
    expect(gymSessionFact(current, []).worked).toEqual([worked("Hip thrust"), worked("Curl de bíceps"), worked("Jalón al pecho"), worked("Peso muerto")]);
  });

  it("sin filas: sin músculos, volumen 0 y nada que afirmar", () => {
    expect(gymSessionFact(session("now", TODAY, []), [session("a", "2026-12-03", [row("Press de banca", 55)])])).toEqual({
      volume: 0,
      bodyweightRows: 0,
      previous: null,
      newBests: [],
      firstWithWeight: [],
      worked: [],
    });
  });
});

describe("gymWeekVolume", () => {
  // Hoy es jueves: las semanas anteriores (11-30, 11-23, 11-16, 11-09) se cortan de lunes a jueves.
  it("suma el volumen de la semana hasta hoy y lo compara con el promedio de las 4 anteriores hasta el mismo día", () => {
    const sessions = [
      { date: MON, rows: [row("Press de banca", 50)] }, // 1500
      { date: "2026-12-09", rows: [row("Sentadilla", 100, 3, 5), row("Dominadas", null)] }, // 1500
      vol(TODAY, 1000), // hoy cuenta
      vol("2026-12-11", 5000), // futuro: no cuenta
      vol("2026-12-13", 5000), // futuro: no cuenta
      vol("2026-12-02", 2000), // semana 11-30, miércoles: 2000
      vol("2026-12-04", 3000), // semana 11-30, viernes: después del jueves, no entra
      // semana 11-23: sin gimnasio → 0
      vol("2026-11-19", 1200), // semana 11-16, jueves: entra (mismo día)
      vol("2026-11-09", 800), // semana 11-09, lunes: 800 (primera sesión con volumen)
    ];
    // (2000 + 0 + 1200 + 800) / 4 = 1000
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 4000, avgPrev4: 1000, weeksCounted: 4 });
  });

  it("sin sesiones: 0 y promedio null", () => {
    expect(gymWeekVolume([], MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("solo esta semana: promedio null y 0 semanas contadas", () => {
    expect(gymWeekVolume([vol(MON, 1500)], MON, TODAY)).toEqual({ current: 1500, avgPrev4: null, weeksCounted: 0 });
  });

  it("las semanas en 0 cuentan solo desde la primera sesión con volumen", () => {
    const sessions = [vol(MON, 1000), vol("2026-11-24", 900)]; // primera en la semana 11-23; 11-30 en 0
    // (0 + 900) / 2 = 450
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 1000, avgPrev4: 450, weeksCounted: 2 });
  });

  it("una sesión solo con peso corporal (o sin filas) no adelanta la primera sesión con volumen", () => {
    const sessions = [
      vol(MON, 1000),
      vol("2026-12-01", 600), // semana 11-30: primera con volumen
      { date: "2026-11-10", rows: [row("Dominadas", null, 3, 8)] }, // semana 11-09: peso corporal
      { date: "2026-11-17", rows: [] }, // semana 11-16: solo duración
    ];
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 1000, avgPrev4: 600, weeksCounted: 1 });
  });

  it("si la primera sesión cae después del corte de su semana, esa semana igual entra al promedio en 0", () => {
    const sessions = [
      vol("2026-11-28", 900), // semana 11-23, sábado: no suma (corte en jueves), pero la semana cuenta
      vol("2026-12-01", 600), // semana 11-30, martes
    ];
    // (600 + 0) / 2 = 300
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 0, avgPrev4: 300, weeksCounted: 2 });
  });

  it("una sesión de hace más de 4 semanas no entra al promedio, pero hace contar las 4 semanas en 0", () => {
    const sessions = [vol("2026-11-02", 5000), vol(MON, 700)];
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 700, avgPrev4: 0, weeksCounted: 4 });
  });

  it("las sesiones posteriores a hoy no cuentan aunque sean de esta semana", () => {
    expect(gymWeekVolume([vol("2026-12-11", 2000), vol("2026-12-13", 3000)], MON, TODAY)).toEqual({
      current: 0,
      avgPrev4: null,
      weeksCounted: 0,
    });
  });

  it("una semana solo con peso corporal tiene volumen 0", () => {
    const sessions = [{ date: MON, rows: [row("Dominadas", null, 3, 8), row("Fondos", null)] }];
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 0, avgPrev4: null, weeksCounted: 0 });
  });

  it("si hoy es lunes, las semanas anteriores cuentan solo su lunes", () => {
    const sessions = [vol(MON, 400), vol("2026-11-30", 500), vol("2026-12-01", 700)];
    expect(gymWeekVolume(sessions, MON, MON)).toEqual({ current: 400, avgPrev4: 500, weeksCounted: 1 });
  });

  it("si hoy es domingo, cuentan las semanas completas", () => {
    const sessions = [vol(MON, 400), vol("2026-12-13", 600), vol("2026-12-06", 900), vol("2026-11-30", 300)];
    expect(gymWeekVolume(sessions, MON, "2026-12-13")).toEqual({ current: 1000, avgPrev4: 1200, weeksCounted: 1 });
  });

  it("suma varias sesiones del mismo día", () => {
    const sessions = [vol(TODAY, 1000), vol(TODAY, 500), vol("2026-12-03", 300), vol("2026-12-03", 200)];
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 1500, avgPrev4: 500, weeksCounted: 1 });
  });

  it("redondea el promedio de las semanas anteriores", () => {
    const sessions = [vol("2026-12-01", 45), vol("2026-11-24", 50)]; // (45 + 50) / 2 = 47,5
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 0, avgPrev4: 48, weeksCounted: 2 });
  });

  it("el volumen de la semana no se redondea (medios kilos)", () => {
    const sessions = [{ date: MON, rows: [row("Curl de bíceps", 12.5, 3, 9)] }]; // 337,5
    expect(gymWeekVolume(sessions, MON, TODAY).current).toBe(337.5);
  });

  it("no depende del orden de las sesiones", () => {
    const sessions = [vol("2026-11-24", 900), vol(MON, 1000), vol("2026-12-02", 300), vol("2026-11-10", 100)];
    const reversed = [...sessions].reverse();
    expect(gymWeekVolume(reversed, MON, TODAY)).toEqual(gymWeekVolume(sessions, MON, TODAY));
    // (300 + 900 + 0 + 100) / 4 = 325
    expect(gymWeekVolume(sessions, MON, TODAY)).toEqual({ current: 1000, avgPrev4: 325, weeksCounted: 4 });
  });
});

describe("gymWeekVolume — historial cortado", () => {
  it("si lo cargado no alcanza a cubrir las 4 semanas anteriores, no hay promedio", () => {
    const s = [vol("2026-11-26", 1000), vol(TODAY, 500)];
    expect(gymWeekVolume(s, MON, TODAY, { historyComplete: false })).toEqual({ current: 500, avgPrev4: null, weeksCounted: 0 });
    expect(gymWeekVolume(s, MON, TODAY).avgPrev4).not.toBeNull();
  });
  it("si lo cargado parte justo el primer día de esas 4 semanas, no alcanza (ese día pudo quedar a medias)", () => {
    const s = [vol("2026-11-09", 100), vol("2026-11-26", 1000), vol(TODAY, 500)];
    expect(gymWeekVolume(s, MON, TODAY, { historyComplete: false }).avgPrev4).toBeNull();
  });
  it("si lo cargado parte antes de esas 4 semanas, el promedio vale aunque esté cortado", () => {
    const s = [vol("2026-11-01", 100), vol("2026-11-26", 1000), vol(TODAY, 500)];
    expect(gymWeekVolume(s, MON, TODAY, { historyComplete: false })).toEqual(gymWeekVolume(s, MON, TODAY));
  });
});

describe("gymWeekCounts", () => {
  const log = (date: string, source = "tap", sportId = "gym") => ({ date, sportId, source });
  it("cuenta sesiones, con volumen, solo peso corporal y sin ejercicios anotados (solo las del plan)", () => {
    const logs = [log("2026-12-08"), log("2026-12-09"), log("2026-12-10"), log("2026-12-10", "manual"), log("2026-12-09", "tap", "swimming"), log("2026-12-01")];
    const sessions = [
      { date: "2026-12-08", rows: [row("Press de banca", 60)], tap: true },
      { date: "2026-12-09", rows: [row("Dominadas", null)], tap: true },
      { date: "2026-12-01", rows: [row("Press de banca", 50)], tap: true },
    ];
    expect(gymWeekCounts(logs, sessions, MON, TODAY)).toEqual({ weekSessions: 4, withVolume: 1, bodyweightOnly: 1, notLogged: 1 });
  });
  it("sin gimnasio esta semana: todo en 0", () => {
    expect(gymWeekCounts([], [], MON, TODAY)).toEqual({ weekSessions: 0, withVolume: 0, bodyweightOnly: 0, notLogged: 0 });
  });
});
