import { describe, expect, it } from "vitest";
import { getConstraints } from "./rules";
import { applyCalendar, applyOverrides, classifyEvent, suggestKind, dayContexts, hasExamWeek, normalizeTitle, placeBoundSportsOf } from "./calendar";
import type { BusyBlock, CalendarRule, DayContext, DayEvent, DayOverride, EventCategory, RawEvent } from "./calendar";
import { RULES } from "./rules";
import type { AvailabilitySlot, Constraints } from "./types";

// Semana del lunes 2026-12-07 al domingo 2026-12-13.
const WEEK = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
const EMPTY: DayContext = { away: false, noHard: false, exam: false, busy: [], facilities: [], blocked: false };

const timed = (title: string): RawEvent => ({ title, allDay: false });
const allDay = (title: string): RawEvent => ({ title, allDay: true });

const dayEv = (category: DayEvent["category"], startDate: string, endDate = startDate): DayEvent => ({
  category, startDate, endDate, allDay: true,
});
const timedEv = (
  category: DayEvent["category"], startDate: string, startMin: number, endMin: number, endDate = startDate,
): DayEvent => ({ category, startDate, endDate, allDay: false, startMin, endMin });

describe("normalizeTitle", () => {
  it("pasa a minúsculas y quita tildes", () => {
    expect(normalizeTitle("Interrogación")).toBe("interrogacion");
    expect(normalizeTitle("ÉXAMEN Cálculo")).toBe("examen calculo");
  });
  it("convierte ñ en n y quita otros diacríticos (ü)", () => {
    expect(normalizeTitle("Cumpleaños Ñuñoa")).toBe("cumpleanos nunoa");
    expect(normalizeTitle("Pingüino")).toBe("pinguino");
  });
  it("recorta espacios en los extremos y colapsa los internos", () => {
    expect(normalizeTitle("  Viaje    a   Pucón  ")).toBe("viaje a pucon");
    expect(normalizeTitle("Pega\t\tturno")).toBe("pega turno");
  });
  it("un título vacío o solo espacios queda vacío", () => {
    expect(normalizeTitle("")).toBe("");
    expect(normalizeTitle("   ")).toBe("");
  });
});

describe("classifyEvent", () => {
  describe("reglas del usuario", () => {
    it("una regla que coincide por substring define la categoría", () => {
      const rules: CalendarRule[] = [{ pattern: "futbol", category: "active" }];
      expect(classifyEvent(timed("Partido de fútbol con amigos"), "mixed", rules)).toBe("active");
    });
    it("compara normalizando tanto el título como el patrón", () => {
      const rules: CalendarRule[] = [{ pattern: "  CUMPLEAÑOS  ", category: "busy" }];
      expect(classifyEvent(allDay("Cumpleanos Pedro"), "mixed", rules)).toBe("busy");
    });
    it("si varias reglas coinciden, gana el patrón más largo (sin importar el orden)", () => {
      const rules: CalendarRule[] = [
        { pattern: "viaje", category: "away" },
        { pattern: "viaje de trabajo", category: "busy" },
      ];
      expect(classifyEvent(timed("Viaje de trabajo Concepción"), "mixed", rules)).toBe("busy");
      expect(classifyEvent(timed("Viaje de trabajo Concepción"), "mixed", [...rules].reverse())).toBe("busy");
    });
    it("una regla manda incluso en calendarios exam y quiz", () => {
      const rules: CalendarRule[] = [{ pattern: "ayudantia", category: "busy" }];
      expect(classifyEvent(timed("Ayudantía IIC2154"), "exam", rules)).toBe("busy");
      expect(classifyEvent(timed("Ayudantía IIC2154"), "quiz", rules)).toBe("busy");
    });
    it("una regla manda sobre las palabras clave", () => {
      const rules: CalendarRule[] = [{ pattern: "examen de grado javi", category: "ignore" }];
      expect(classifyEvent(timed("Examen de grado Javi"), "mixed", rules)).toBe("ignore");
    });
    it("un patrón vacío o solo espacios se ignora (no coincide con todo)", () => {
      const rules: CalendarRule[] = [
        { pattern: "", category: "away" },
        { pattern: "   ", category: "away" },
      ];
      expect(classifyEvent(timed("Reunión"), "busy", rules)).toBe("busy");
      expect(classifyEvent(allDay("Cumpleaños Pedro"), "mixed", rules)).toBe("ignore");
    });
    it("si ninguna regla coincide, sigue con el resto del orden", () => {
      const rules: CalendarRule[] = [{ pattern: "tenis", category: "active" }];
      expect(classifyEvent(timed("Cualquier cosa"), "exam", rules)).toBe("exam");
    });
    it("sin reglas (parámetro omitido) funciona igual", () => {
      expect(classifyEvent(timed("Turno pega"), "busy")).toBe("busy");
    });
  });

  describe("tipo de calendario", () => {
    it("todo evento de un calendario exam es exam, sin importar título ni allDay", () => {
      expect(classifyEvent(timed("Cálculo III"), "exam")).toBe("exam");
      expect(allDayCase("exam")).toBe("exam");
      expect(classifyEvent(timed("Vacaciones"), "exam")).toBe("exam");
    });
    it("todo evento de un calendario quiz es quiz, sin importar título ni allDay", () => {
      expect(classifyEvent(timed("I2 Probabilidades"), "quiz")).toBe("quiz");
      expect(allDayCase("quiz")).toBe("quiz");
      expect(classifyEvent(timed("Examen final"), "quiz")).toBe("quiz");
    });
    function allDayCase(kind: "exam" | "quiz") {
      return classifyEvent(allDay("Algo sin palabra clave"), kind);
    }
  });

  describe("palabras clave (busy y mixed)", () => {
    it.each(["busy", "mixed"] as const)("en %s: vacaciones, viaje y playa → away", (kind) => {
      expect(classifyEvent(allDay("Vacaciones en el sur"), kind)).toBe("away");
      expect(classifyEvent(allDay("VIAJE a Pucón"), kind)).toBe("away");
      expect(classifyEvent(timed("Día de playa"), kind)).toBe("away");
    });
    it.each(["busy", "mixed"] as const)("en %s: examen → exam", (kind) => {
      expect(classifyEvent(timed("Examen Cálculo"), kind)).toBe("exam");
      expect(classifyEvent(allDay("EXÁMEN final"), kind)).toBe("exam");
    });
    it.each(["busy", "mixed"] as const)("en %s: interrogación (con o sin tilde) → quiz", (kind) => {
      expect(classifyEvent(timed("Interrogación 2 IIC2154"), kind)).toBe("quiz");
      expect(classifyEvent(allDay("interrogacion 1"), kind)).toBe("quiz");
    });
    it("si un título tiene away y examen, gana away", () => {
      expect(classifyEvent(allDay("Viaje después del examen"), "mixed")).toBe("away");
      expect(classifyEvent(timed("Examen y luego playa"), "busy")).toBe("away");
    });
  });

  describe("por defecto", () => {
    it("evento con horario sin palabra clave → busy", () => {
      expect(classifyEvent(timed("Matrimonio Javi"), "mixed")).toBe("busy");
      expect(classifyEvent(timed("Turno pega"), "busy")).toBe("busy");
    });
    it("evento de día completo sin palabra clave → ignore", () => {
      expect(classifyEvent(allDay("Cumpleaños Pedro"), "mixed")).toBe("ignore");
      expect(classifyEvent(allDay("Entrega tarea"), "busy")).toBe("ignore");
    });
  });
});

describe("dayContexts", () => {
  it("sin eventos, devuelve un contexto vacío para cada fecha pedida", () => {
    const c = dayContexts([], WEEK);
    expect(Object.keys(c).sort()).toEqual(WEEK);
    for (const d of WEEK) expect(c[d]).toEqual(EMPTY);
  });

  it("sin fechas pedidas, devuelve un objeto vacío", () => {
    expect(dayContexts([dayEv("exam", "2026-12-09")], [])).toEqual({});
  });

  it("fechas de eventos fuera de las fechas pedidas no aparecen", () => {
    const c = dayContexts([dayEv("away", "2026-12-20"), timedEv("busy", "2026-12-01", 600, 660)], WEEK);
    expect(Object.keys(c).sort()).toEqual(WEEK);
    for (const d of WEEK) expect(c[d]).toEqual(EMPTY);
  });

  describe("away", () => {
    it("marca un día de viaje", () => {
      const c = dayContexts([dayEv("away", "2026-12-09")], WEEK);
      expect(c["2026-12-09"]).toEqual({ ...EMPTY, away: true });
      expect(c["2026-12-08"]).toEqual(EMPTY);
      expect(c["2026-12-10"]).toEqual(EMPTY);
    });
    it("vacaciones de varios días marcan todas las fechas de inicio a fin, inclusive", () => {
      const c = dayContexts([dayEv("away", "2026-12-10", "2026-12-12")], WEEK);
      expect(WEEK.filter((d) => c[d]!.away)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
    });
    it("vacaciones que cruzan semanas marcan solo las fechas pedidas que caen dentro", () => {
      const c = dayContexts([dayEv("away", "2026-12-04", "2026-12-08")], WEEK);
      expect(WEEK.filter((d) => c[d]!.away)).toEqual(["2026-12-07", "2026-12-08"]);
      expect(c["2026-12-04"]).toBeUndefined();
    });
    it("vacaciones que cruzan meses marcan todos los días", () => {
      const dates = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
      const c = dayContexts([dayEv("away", "2026-12-31", "2027-01-02")], dates);
      expect(dates.map((d) => c[d]!.away)).toEqual([false, true, true, true]);
    });
    it("away no impone noHard ni exam", () => {
      const c = dayContexts([dayEv("away", "2026-12-09")], WEEK);
      expect(c["2026-12-09"]!.noHard).toBe(false);
      expect(c["2026-12-09"]!.exam).toBe(false);
    });
  });

  describe("exam", () => {
    it("el día del examen tiene exam y noHard; el día anterior solo noHard", () => {
      const c = dayContexts([dayEv("exam", "2026-12-10")], WEEK);
      expect(c["2026-12-10"]).toEqual({ ...EMPTY, exam: true, noHard: true });
      expect(c["2026-12-09"]).toEqual({ ...EMPTY, noHard: true });
      expect(c["2026-12-08"]).toEqual(EMPTY);
      expect(c["2026-12-11"]).toEqual(EMPTY);
    });
    it("examen de varios días: cada día tiene exam y el anterior al primero noHard", () => {
      const c = dayContexts([dayEv("exam", "2026-12-10", "2026-12-11")], WEEK);
      expect(WEEK.filter((d) => c[d]!.exam)).toEqual(["2026-12-10", "2026-12-11"]);
      expect(WEEK.filter((d) => c[d]!.noHard)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
    });
    it("examen el lunes marca noHard el domingo anterior si está entre las fechas pedidas", () => {
      const dates = ["2026-12-06", ...WEEK];
      const c = dayContexts([dayEv("exam", "2026-12-07")], dates);
      expect(c["2026-12-06"]).toEqual({ ...EMPTY, noHard: true });
      expect(c["2026-12-07"]).toEqual({ ...EMPTY, exam: true, noHard: true });
    });
    it("examen el lunes siguiente marca noHard el domingo de esta semana (aunque el examen no aparezca)", () => {
      const c = dayContexts([dayEv("exam", "2026-12-14")], WEEK);
      expect(c["2026-12-13"]).toEqual({ ...EMPTY, noHard: true });
      expect(c["2026-12-14"]).toBeUndefined();
    });
    it("examen el 1 de un mes marca noHard el último día del mes anterior", () => {
      const c = dayContexts([dayEv("exam", "2027-01-01")], ["2026-12-31", "2027-01-01"]);
      expect(c["2026-12-31"]!.noHard).toBe(true);
      expect(c["2026-12-31"]!.exam).toBe(false);
    });
    it("un examen con horario también marca exam y noHard", () => {
      const c = dayContexts([timedEv("exam", "2026-12-10", 540, 720)], WEEK);
      expect(c["2026-12-10"]!.exam).toBe(true);
      expect(c["2026-12-10"]!.noHard).toBe(true);
      expect(c["2026-12-09"]!.noHard).toBe(true);
    });
  });

  describe("quiz", () => {
    it("marca noHard ese día y el anterior, sin exam", () => {
      const c = dayContexts([dayEv("quiz", "2026-12-09")], WEEK);
      expect(c["2026-12-09"]).toEqual({ ...EMPTY, noHard: true });
      expect(c["2026-12-08"]).toEqual({ ...EMPTY, noHard: true });
      expect(c["2026-12-07"]).toEqual(EMPTY);
      expect(c["2026-12-10"]).toEqual(EMPTY);
    });
  });

  describe("busy", () => {
    it("un evento con horario genera un bloque {startMin, endMin} ese día", () => {
      const c = dayContexts([timedEv("busy", "2026-12-08", 540, 780)], WEEK);
      expect(c["2026-12-08"]).toEqual({ ...EMPTY, busy: [{ startMin: 540, endMin: 780 }] });
    });
    it("los bloques quedan ordenados por inicio", () => {
      const c = dayContexts(
        [timedEv("busy", "2026-12-08", 900, 960), timedEv("busy", "2026-12-08", 480, 540)],
        WEEK,
      );
      expect(c["2026-12-08"]!.busy).toEqual([
        { startMin: 480, endMin: 540 },
        { startMin: 900, endMin: 960 },
      ]);
    });
    it("bloques que se solapan se fusionan", () => {
      const c = dayContexts(
        [timedEv("busy", "2026-12-08", 600, 720), timedEv("busy", "2026-12-08", 660, 780)],
        WEEK,
      );
      expect(c["2026-12-08"]!.busy).toEqual([{ startMin: 600, endMin: 780 }]);
    });
    it("bloques que se tocan se fusionan", () => {
      const c = dayContexts(
        [timedEv("busy", "2026-12-08", 600, 660), timedEv("busy", "2026-12-08", 660, 720)],
        WEEK,
      );
      expect(c["2026-12-08"]!.busy).toEqual([{ startMin: 600, endMin: 720 }]);
    });
    it("un bloque contenido en otro se absorbe", () => {
      const c = dayContexts(
        [timedEv("busy", "2026-12-08", 480, 1080), timedEv("busy", "2026-12-08", 600, 660)],
        WEEK,
      );
      expect(c["2026-12-08"]!.busy).toEqual([{ startMin: 480, endMin: 1080 }]);
    });
    it("fusiona en cadena y deja separados los que no se tocan", () => {
      const c = dayContexts(
        [
          timedEv("busy", "2026-12-08", 1200, 1260),
          timedEv("busy", "2026-12-08", 540, 600),
          timedEv("busy", "2026-12-08", 590, 650),
          timedEv("busy", "2026-12-08", 650, 700),
        ],
        WEEK,
      );
      expect(c["2026-12-08"]!.busy).toEqual([
        { startMin: 540, endMin: 700 },
        { startMin: 1200, endMin: 1260 },
      ]);
    });
    it("bloques de días distintos no se mezclan", () => {
      const c = dayContexts(
        [timedEv("busy", "2026-12-08", 540, 600), timedEv("busy", "2026-12-09", 570, 630)],
        WEEK,
      );
      expect(c["2026-12-08"]!.busy).toEqual([{ startMin: 540, endMin: 600 }]);
      expect(c["2026-12-09"]!.busy).toEqual([{ startMin: 570, endMin: 630 }]);
    });
    it("un evento que cruza medianoche se parte en dos días", () => {
      const dates = ["2026-12-05", "2026-12-06"];
      const c = dayContexts([timedEv("busy", "2026-12-05", 1320, 60, "2026-12-06")], dates);
      expect(c["2026-12-05"]!.busy).toEqual([{ startMin: 1320, endMin: 1440 }]);
      expect(c["2026-12-06"]!.busy).toEqual([{ startMin: 0, endMin: 60 }]);
    });
    it("busy de día completo bloquea el día entero, cada día del rango", () => {
      const c = dayContexts([dayEv("busy", "2026-12-11", "2026-12-12")], WEEK);
      expect(c["2026-12-11"]!.busy).toEqual([{ startMin: 0, endMin: 1440 }]);
      expect(c["2026-12-12"]!.busy).toEqual([{ startMin: 0, endMin: 1440 }]);
      expect(c["2026-12-13"]!.busy).toEqual([]);
    });
    it("un día completo busy absorbe los bloques con horario de ese día", () => {
      const c = dayContexts(
        [timedEv("busy", "2026-12-11", 600, 700), dayEv("busy", "2026-12-11")],
        WEEK,
      );
      expect(c["2026-12-11"]!.busy).toEqual([{ startMin: 0, endMin: 1440 }]);
    });
    it("busy no impone away, noHard ni exam", () => {
      const c = dayContexts([timedEv("busy", "2026-12-08", 540, 780)], WEEK);
      const d = c["2026-12-08"]!;
      expect([d.away, d.noHard, d.exam]).toEqual([false, false, false]);
    });
  });

  describe("ignore y active", () => {
    it("no tienen efecto en el contexto", () => {
      const c = dayContexts(
        [
          dayEv("ignore", "2026-12-08"),
          timedEv("ignore", "2026-12-09", 600, 700),
          timedEv("active", "2026-12-10", 1080, 1140),
          dayEv("active", "2026-12-11"),
        ],
        WEEK,
      );
      for (const d of WEEK) expect(c[d]).toEqual(EMPTY);
    });
  });

  it("combina categorías distintas en la misma semana", () => {
    const c = dayContexts(
      [
        dayEv("quiz", "2026-12-08"),
        dayEv("exam", "2026-12-10"),
        timedEv("busy", "2026-12-10", 840, 900),
        dayEv("away", "2026-12-12", "2026-12-13"),
      ],
      WEEK,
    );
    expect(c["2026-12-07"]).toEqual({ ...EMPTY, noHard: true });
    expect(c["2026-12-08"]).toEqual({ ...EMPTY, noHard: true });
    expect(c["2026-12-09"]).toEqual({ ...EMPTY, noHard: true });
    expect(c["2026-12-10"]).toEqual({ ...EMPTY, noHard: true, exam: true, busy: [{ startMin: 840, endMin: 900 }] });
    expect(c["2026-12-11"]).toEqual(EMPTY);
    expect(c["2026-12-12"]).toEqual({ ...EMPTY, away: true });
    expect(c["2026-12-13"]).toEqual({ ...EMPTY, away: true });
  });
});

describe("hasExamWeek", () => {
  it("es true si algún día tiene examen", () => {
    expect(hasExamWeek(dayContexts([dayEv("exam", "2026-12-11")], WEEK))).toBe(true);
  });
  it("es false si solo hay interrogaciones (noHard sin exam)", () => {
    expect(hasExamWeek(dayContexts([dayEv("quiz", "2026-12-11")], WEEK))).toBe(false);
  });
  it("es false si el examen es el lunes siguiente (solo deja noHard el domingo)", () => {
    expect(hasExamWeek(dayContexts([dayEv("exam", "2026-12-14")], WEEK))).toBe(false);
  });
  it("es false en una semana sin eventos o sin contextos", () => {
    expect(hasExamWeek(dayContexts([], WEEK))).toBe(false);
    expect(hasExamWeek({})).toBe(false);
  });
});

describe("calendario — decisiones tomadas tras los tests", () => {
  it("un examen con horario también ocupa ese bloque", () => {
    const c = dayContexts(
      [{ category: "exam", startDate: "2026-12-09", endDate: "2026-12-09", allDay: false, startMin: 540, endMin: 660 }],
      ["2026-12-09"],
    );
    expect(c["2026-12-09"]).toMatchObject({ exam: true, noHard: true, busy: [{ startMin: 540, endMin: 660 }] });
  });

  it("un evento con horario de 3 días ocupa completos los días intermedios", () => {
    const c = dayContexts(
      [{ category: "busy", startDate: "2026-12-07", endDate: "2026-12-09", allDay: false, startMin: 1200, endMin: 120 }],
      ["2026-12-07", "2026-12-08", "2026-12-09"],
    );
    expect(c["2026-12-07"]!.busy).toEqual([{ startMin: 1200, endMin: 1440 }]);
    expect(c["2026-12-08"]!.busy).toEqual([{ startMin: 0, endMin: 1440 }]);
    expect(c["2026-12-09"]!.busy).toEqual([{ startMin: 0, endMin: 120 }]);
  });

  it("en empate de largo entre reglas gana la primera", () => {
    expect(classifyEvent({ title: "Paseo sur", allDay: true }, "mixed", [
      { pattern: "paseo", category: "away" },
      { pattern: "sur..", category: "ignore" },
      { pattern: "o sur", category: "busy" },
    ])).toBe("away");
  });
});

describe("applyCalendar", () => {
  // Semana del lunes 2026-12-07 (WEEK). Franja nocturna 18:00–22:00 todos los días.
  const evening = (weekday: number): AvailabilitySlot => ({ weekday, startTime: "18:00", endTime: "22:00" });
  const morning = (weekday: number): AvailabilitySlot => ({ weekday, startTime: "07:00", endTime: "12:00" });
  const ALL_EVENINGS = [0, 1, 2, 3, 4, 5, 6].map(evening);
  const TUE = "2026-12-08"; // weekday 1

  const baseConstraints = (extra: Partial<Constraints> = {}): Constraints => ({
    weekStart: WEEK[0]!,
    fromDate: WEEK[0]!,
    availableDates: [...WEEK],
    maxWeeklyLoad: 1125,
    minRestDays: 1,
    maxConsecutiveHardDays: 2,
    carryHardStreak: 0,
    ...extra,
  });
  /** Contextos vacíos para la semana, con cambios puntuales por fecha. */
  const contexts = (overrides: Record<string, Partial<DayContext>> = {}): Record<string, DayContext> => {
    const c: Record<string, DayContext> = {};
    for (const d of WEEK) c[d] = { ...EMPTY, busy: [], facilities: [] };
    for (const [d, o] of Object.entries(overrides)) c[d] = { ...EMPTY, busy: [], facilities: [], ...o };
    return c;
  };
  const busyOn = (date: string, ...blocks: BusyBlock[]) => contexts({ [date]: { busy: blocks } });
  const hm = (h: number, m = 0) => h * 60 + m;

  describe("sin eventos", () => {
    it("devuelve las mismas fechas disponibles y la misma carga máxima, con awayDates y noHardDates vacíos", () => {
      const c = baseConstraints();
      const r = applyCalendar(c, contexts(), ALL_EVENINGS);
      expect(r.availableDates).toEqual(c.availableDates);
      expect(r.maxWeeklyLoad).toBe(c.maxWeeklyLoad);
      expect(r.awayDates ?? []).toEqual([]);
      expect(r.noHardDates ?? []).toEqual([]);
    });

    it("conserva el resto de las restricciones (semana, fromDate, descanso, racha)", () => {
      const c = baseConstraints({ fromDate: "2026-12-09", carryHardStreak: 1, placeBoundSports: ["swimming"] });
      const r = applyCalendar(c, contexts(), ALL_EVENINGS);
      expect(r).toMatchObject({
        weekStart: c.weekStart,
        fromDate: c.fromDate,
        minRestDays: c.minRestDays,
        maxConsecutiveHardDays: c.maxConsecutiveHardDays,
        carryHardStreak: 1,
        placeBoundSports: ["swimming"],
      });
    });
  });

  it("no muta las restricciones de entrada", () => {
    const c = baseConstraints({ awayDates: [], noHardDates: [] });
    const snapshot = structuredClone(c);
    const ctx = contexts({
      [TUE]: { busy: [{ startMin: 0, endMin: 1440 }] },
      "2026-12-10": { exam: true, noHard: true },
      "2026-12-12": { away: true },
    });
    const r = applyCalendar(c, ctx, ALL_EVENINGS);
    expect(c).toEqual(snapshot);
    expect(r).not.toBe(c);
  });

  describe("bloques ocupados vs franjas disponibles", () => {
    it(`se quita una fecha si dentro de su franja quedan menos de ${RULES.minFreeBlockMinutes} min libres (18:00–21:30 ocupado deja 30)`, () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18), endMin: hm(21, 30) }), ALL_EVENINGS);
      expect(r.availableDates).not.toContain(TUE);
      expect(r.availableDates).toEqual(WEEK.filter((d) => d !== TUE));
    });

    it("se mantiene si quedan 60 min libres seguidos (18:00–21:00 ocupado)", () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18), endMin: hm(21) }), ALL_EVENINGS);
      expect(r.availableDates).toContain(TUE);
    });

    it("se mantiene si quedan exactamente 45 min libres seguidos (borde)", () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18), endMin: hm(21, 15) }), ALL_EVENINGS);
      expect(r.availableDates).toContain(TUE);
    });

    it("se quita si quedan 44 min libres (justo bajo el mínimo)", () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18), endMin: hm(21, 16) }), ALL_EVENINGS);
      expect(r.availableDates).not.toContain(TUE);
    });

    it("con dos franjas (mañana 07–12 y tarde 18–22), basta con que una tenga espacio: tarde ocupada entera → se mantiene", () => {
      const availability = [...ALL_EVENINGS, morning(1)];
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18), endMin: hm(22) }), availability);
      expect(r.availableDates).toContain(TUE);
    });

    it("con dos franjas ocupadas ambas → se quita", () => {
      const availability = [...ALL_EVENINGS, morning(1)];
      const ctx = busyOn(TUE, { startMin: hm(7), endMin: hm(12) }, { startMin: hm(18), endMin: hm(22) });
      const r = applyCalendar(baseConstraints(), ctx, availability);
      expect(r.availableDates).not.toContain(TUE);
    });

    it("dos huecos de 30 min no suman: deben ser minutos seguidos → se quita", () => {
      // Franja 18:00–22:00, ocupado 18:30–21:30: libres 18:00–18:30 y 21:30–22:00.
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18, 30), endMin: hm(21, 30) }), ALL_EVENINGS);
      expect(r.availableDates).not.toContain(TUE);
    });

    it("un hueco entre dos bloques dentro de la franja cuenta si es suficiente", () => {
      // Ocupado 18:00–19:00 y 20:00–22:00: queda 19:00–20:00 (60 min).
      const ctx = busyOn(TUE, { startMin: hm(18), endMin: hm(19) }, { startMin: hm(20), endMin: hm(22) });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS);
      expect(r.availableDates).toContain(TUE);
    });

    it("un día completo ocupado {0, 1440} se quita", () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: 0, endMin: 1440 }), ALL_EVENINGS);
      expect(r.availableDates).not.toContain(TUE);
    });

    it("bloques fuera de la franja no afectan (ocupado en la mañana, franja en la tarde)", () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(8), endMin: hm(17, 30) }), ALL_EVENINGS);
      expect(r.availableDates).toContain(TUE);
    });

    it("solo usa las franjas del weekday de esa fecha (una franja libre de otro día no salva la fecha)", () => {
      // El martes solo tiene franja de tarde (ocupada); la mañana libre es del miércoles.
      const availability = [...ALL_EVENINGS, morning(2)];
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: hm(18), endMin: hm(22) }), availability);
      expect(r.availableDates).not.toContain(TUE);
    });

    it("solo quita la fecha afectada; las demás quedan en el mismo orden", () => {
      const r = applyCalendar(baseConstraints(), busyOn(TUE, { startMin: 0, endMin: 1440 }), ALL_EVENINGS);
      expect(r.availableDates).toEqual(["2026-12-07", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    });
  });

  describe("solo quita fechas, nunca agrega", () => {
    it("una fecha que no estaba en availableDates no aparece aunque esté libre en el calendario", () => {
      const c = baseConstraints({ availableDates: WEEK.filter((d) => d !== "2026-12-09") });
      const r = applyCalendar(c, contexts(), ALL_EVENINGS);
      expect(r.availableDates).not.toContain("2026-12-09");
      expect(r.availableDates).toEqual(c.availableDates);
    });

    it("sin fechas disponibles de entrada, devuelve una lista vacía", () => {
      const r = applyCalendar(baseConstraints({ availableDates: [] }), contexts(), ALL_EVENINGS);
      expect(r.availableDates).toEqual([]);
    });
  });

  describe("semana de examen", () => {
    it(`con examen en la semana, la carga máxima es round(original × ${RULES.examWeekLoadFactor})`, () => {
      const c = baseConstraints({ maxWeeklyLoad: 1125 });
      const r = applyCalendar(c, contexts({ "2026-12-10": { exam: true, noHard: true } }), ALL_EVENINGS);
      expect(r.maxWeeklyLoad).toBe(Math.round(1125 * RULES.examWeekLoadFactor));
      expect(r.maxWeeklyLoad).toBe(788); // 787,5 redondeado
    });

    it("varios días de examen bajan la carga una sola vez (no se multiplica por cada examen)", () => {
      const c = baseConstraints({ maxWeeklyLoad: 1000 });
      const ctx = contexts({ "2026-12-09": { exam: true, noHard: true }, "2026-12-11": { exam: true, noHard: true } });
      expect(applyCalendar(c, ctx, ALL_EVENINGS).maxWeeklyLoad).toBe(700);
    });

    it("sin examen (solo interrogación) la carga máxima no cambia", () => {
      const c = baseConstraints({ maxWeeklyLoad: 1125 });
      const r = applyCalendar(c, contexts({ "2026-12-08": { noHard: true }, "2026-12-09": { noHard: true } }), ALL_EVENINGS);
      expect(r.maxWeeklyLoad).toBe(1125);
    });

    it("un examen fuera de la semana (en contextos extra) no baja la carga", () => {
      const ctx = { ...contexts(), "2026-12-14": { ...EMPTY, exam: true, noHard: true } };
      expect(applyCalendar(baseConstraints({ maxWeeklyLoad: 1125 }), ctx, ALL_EVENINGS).maxWeeklyLoad).toBe(1125);
    });
  });

  describe("awayDates y noHardDates", () => {
    it("completa awayDates y noHardDates con las fechas marcadas de la semana", () => {
      const ctx = contexts({
        "2026-12-09": { noHard: true },
        "2026-12-10": { exam: true, noHard: true },
        "2026-12-12": { away: true },
        "2026-12-13": { away: true },
      });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS);
      expect([...(r.awayDates ?? [])].sort()).toEqual(["2026-12-12", "2026-12-13"]);
      expect([...(r.noHardDates ?? [])].sort()).toEqual(["2026-12-09", "2026-12-10"]);
    });

    it("ignora fechas de contextos fuera de la semana de weekStart (lunes a domingo)", () => {
      const ctx: Record<string, DayContext> = {
        "2026-12-06": { ...EMPTY, away: true, noHard: true }, // domingo anterior
        ...contexts({ "2026-12-13": { away: true, noHard: true } }),
        "2026-12-14": { ...EMPTY, away: true, noHard: true, exam: true }, // lunes siguiente
      };
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS);
      expect(r.awayDates).toEqual(["2026-12-13"]);
      expect(r.noHardDates).toEqual(["2026-12-13"]);
    });

    it("un día away sigue en availableDates (el generador decide qué deporte cabe)", () => {
      const r = applyCalendar(baseConstraints(), contexts({ "2026-12-12": { away: true } }), ALL_EVENINGS);
      expect(r.availableDates).toContain("2026-12-12");
      expect(r.awayDates).toEqual(["2026-12-12"]);
    });

    it("un día noHard sigue en availableDates", () => {
      const r = applyCalendar(baseConstraints(), contexts({ "2026-12-09": { noHard: true } }), ALL_EVENINGS);
      expect(r.availableDates).toContain("2026-12-09");
    });
  });
});

describe("calendario — casos de la revisión", () => {
  const D = (category: EventCategory, startDate: string, endDate: string, extra: Partial<DayEvent> = {}): DayEvent =>
    ({ category, startDate, endDate, allDay: false, ...extra });

  it("un examen de 21:00 a 00:00 no marca el día siguiente", () => {
    const c = dayContexts([D("exam", "2026-12-09", "2026-12-10", { startMin: 1260, endMin: 0 })], ["2026-12-09", "2026-12-10"]);
    expect(c["2026-12-09"]).toMatchObject({ exam: true, busy: [{ startMin: 1260, endMin: 1440 }] });
    expect(c["2026-12-10"]).toMatchObject({ exam: false, noHard: false, busy: [] });
  });

  it("fechas inválidas se descartan sin lanzar; end < start cuenta como un día", () => {
    expect(() => dayContexts([D("away", "no-es-fecha", "2026-12-09")], ["2026-12-09"])).not.toThrow();
    const c = dayContexts([D("away", "2026-12-09", "2026-12-01", { allDay: true })], ["2026-12-08", "2026-12-09", "2026-12-10"]);
    expect([c["2026-12-08"]!.away, c["2026-12-09"]!.away, c["2026-12-10"]!.away]).toEqual([false, true, false]);
  });

  it("un viaje largo que empezó hace más de un año igual marca la semana", () => {
    const c = dayContexts([D("away", "2025-01-01", "2026-12-31", { allDay: true })], ["2026-12-09"]);
    expect(c["2026-12-09"]!.away).toBe(true);
  });

  it("minutos fuera de rango se recortan a 0..1440", () => {
    const c = dayContexts([D("busy", "2026-12-09", "2026-12-09", { startMin: -30, endMin: 2000 })], ["2026-12-09"]);
    expect(c["2026-12-09"]!.busy).toEqual([{ startMin: 0, endMin: 1440 }]);
  });

  it("palabras clave por palabra completa", () => {
    expect(classifyEvent({ title: "Clase en Playas del sur", allDay: false }, "mixed")).toBe("busy");
    expect(classifyEvent({ title: "Playa Ancha con amigos", allDay: true }, "mixed")).toBe("away");
  });
});

describe("placeBoundSportsOf", () => {
  it("solo piscina o cancha cuentan como lugar", () => {
    expect(placeBoundSportsOf([
      { sportId: "swimming", requirements: ["pool"] },
      { sportId: "tennis", requirements: ["court", "partner"] },
      { sportId: "boxeo", requirements: ["partner"] },
      { sportId: "running" },
    ])).toEqual(["swimming", "tennis"]);
  });

  it("la cancha de fútbol y el gimnasio también son lugares (ADR 0019)", () => {
    expect(placeBoundSportsOf([
      { sportId: "football", requirements: ["field", "partner"] },
      { sportId: "gym", requirements: ["gym"] },
      { sportId: "hiking", requirements: [] },
    ])).toEqual(["football", "gym"]);
  });

  it("fuera de casa con gimnasio: se puede gimnasio, no fútbol", () => {
    const slots = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "07:00", endTime: "22:00" }));
    const base = getConstraints(slots, [], "2026-12-07", "2026-12-07", 150);
    const ctx = applyOverrides(dayContexts([], datesOfWeekFrom("2026-12-07")), [
      { dateFrom: "2026-12-09", dateTo: "2026-12-09", away: true, facilities: ["gym"] },
    ]);
    const c = applyCalendar(base, ctx, slots, [
      { sportId: "football", requirements: ["field", "partner"] },
      { sportId: "gym", requirements: ["gym"] },
    ]);
    expect(c.awayAllowedSports?.["2026-12-09"]).toEqual(["gym"]);
  });
});

describe("semana de examen que aparece a mitad de semana", () => {
  it("si lo ya hecho supera la nueva carga máxima, no se agrega nada y el plan sigue siendo válido", async () => {
    const { generatePlan } = await import("./plan");
    const { getConstraints, validatePlan } = await import("./rules");
    const slots = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "07:00", endTime: "22:00" }));
    const base = getConstraints(slots, [], "2026-12-07", "2026-12-10", 150);
    const ctx = dayContexts([{ category: "exam", startDate: "2026-12-11", endDate: "2026-12-11", allDay: true }], datesOfWeekFrom("2026-12-07"));
    const c = applyCalendar(base, ctx, slots);
    const done = [
      { date: "2026-12-07", sportId: "tennis", durationMin: 120, intensity: "hard" as const, status: "done" as const },
      { date: "2026-12-08", sportId: "swimming", durationMin: 120, intensity: "hard" as const, status: "done" as const },
    ];
    const fresh = generatePlan({
      goal: 150, minutesAlreadyDone: 240, sports: [{ sportId: "swimming", typicalDurationMin: 45 }], constraints: c, existingSessions: done,
    });
    expect(fresh).toEqual([]);
    expect(validatePlan([...done, ...fresh], c)).toEqual({ ok: true });
  });
});

function datesOfWeekFrom(monday: string): string[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(Date.parse(monday) + i * 864e5).toISOString().slice(0, 10));
}

// ---------------------------------------------------------------------------
// Fase 2c — ajustes del usuario por día (ADR 0006 + ADR 0012)
// ---------------------------------------------------------------------------

/** Contextos frescos de la semana (sin arreglos compartidos), con cambios puntuales por fecha. */
function weekContexts(changes: Record<string, Partial<DayContext>> = {}): Record<string, DayContext> {
  const c: Record<string, DayContext> = {};
  for (const d of WEEK) c[d] = { ...EMPTY, busy: [], facilities: [] };
  for (const [d, o] of Object.entries(changes)) c[d] = { ...EMPTY, busy: [], facilities: [], ...o };
  return c;
}
const ov = (dateFrom: string, dateTo: string, fields: Omit<DayOverride, "dateFrom" | "dateTo"> = {}): DayOverride => ({
  dateFrom, dateTo, ...fields,
});

describe("applyOverrides", () => {
  const WED = "2026-12-09";
  const THU = "2026-12-10";

  describe("alcance y pureza", () => {
    it("no muta los contextos ni los ajustes de entrada", () => {
      const ctx = weekContexts({ [WED]: { away: true, noHard: true, exam: true, busy: [{ startMin: 600, endMin: 700 }] } });
      const overrides = [ov(WED, THU, { away: false, facilities: ["pool"], load: "normal", noTraining: true })];
      const ctxSnap = structuredClone(ctx);
      const ovSnap = structuredClone(overrides);
      const r = applyOverrides(ctx, overrides);
      expect(ctx).toEqual(ctxSnap);
      expect(overrides).toEqual(ovSnap);
      expect(r).not.toBe(ctx);
      expect(r[WED]).not.toBe(ctx[WED]);
    });

    it("sin ajustes devuelve contextos iguales a los de entrada", () => {
      const ctx = weekContexts({ [WED]: { away: true, exam: true, noHard: true } });
      expect(applyOverrides(ctx, [])).toEqual(ctx);
    });

    it("solo afecta las fechas dentro de [dateFrom, dateTo], ambos extremos incluidos", () => {
      const r = applyOverrides(weekContexts(), [ov(WED, "2026-12-11", { away: true })]);
      expect(WEEK.filter((d) => r[d]!.away)).toEqual([WED, THU, "2026-12-11"]);
    });

    it("un ajuste de un solo día (dateFrom === dateTo) afecta solo ese día", () => {
      const r = applyOverrides(weekContexts(), [ov(WED, WED, { noTraining: true })]);
      expect(WEEK.filter((d) => r[d]!.blocked)).toEqual([WED]);
    });

    it("un ajuste que se sale del rango de contextos no agrega fechas nuevas", () => {
      const r = applyOverrides(weekContexts(), [ov("2026-12-12", "2026-12-20", { away: true })]);
      expect(Object.keys(r).sort()).toEqual(WEEK);
      expect(WEEK.filter((d) => r[d]!.away)).toEqual(["2026-12-12", "2026-12-13"]);
      expect(r["2026-12-14"]).toBeUndefined();
    });

    it("un ajuste completamente fuera de las fechas no cambia nada", () => {
      const ctx = weekContexts();
      const r = applyOverrides(ctx, [ov("2026-12-20", "2026-12-25", { away: true, noTraining: true })]);
      expect(r).toEqual(ctx);
    });

    it("campos ausentes o null no cambian nada", () => {
      const ctx = weekContexts({ [WED]: { away: true, noHard: true, exam: true, facilities: ["pool"], blocked: true } });
      const r = applyOverrides(ctx, [
        ov(WED, WED),
        ov(WED, WED, { away: null, facilities: null, load: null, noTraining: null }),
      ]);
      expect(r[WED]).toEqual(ctx[WED]);
    });
  });

  describe("away", () => {
    it("away: false manda sobre el calendario (\"estoy en casa\" aunque diga vacaciones)", () => {
      const r = applyOverrides(weekContexts({ [WED]: { away: true } }), [ov(WED, WED, { away: false })]);
      expect(r[WED]!.away).toBe(false);
    });

    it("away: true marca fuera de casa un día que el calendario no marcaba", () => {
      const r = applyOverrides(weekContexts(), [ov(WED, WED, { away: true })]);
      expect(r[WED]!.away).toBe(true);
    });
  });

  describe("facilities", () => {
    it("facilities reemplaza la lista (no la suma)", () => {
      const r = applyOverrides(weekContexts({ [WED]: { facilities: ["court"] } }), [ov(WED, WED, { facilities: ["pool"] })]);
      expect(r[WED]!.facilities).toEqual(["pool"]);
    });

    it("facilities: [] (no null) también reemplaza: deja la lista vacía", () => {
      const r = applyOverrides(weekContexts({ [WED]: { facilities: ["pool"] } }), [ov(WED, WED, { facilities: [] })]);
      expect(r[WED]!.facilities).toEqual([]);
    });

    it("la lista del resultado no comparte referencia con la del ajuste", () => {
      const facilities = ["pool"];
      const r = applyOverrides(weekContexts(), [ov(WED, THU, { facilities })]);
      r[WED]!.facilities.push("court");
      expect(facilities).toEqual(["pool"]);
      expect(r[THU]!.facilities).toEqual(["pool"]);
    });
  });

  describe("load", () => {
    it("load: normal quita noHard y exam ese día (\"tengo examen pero no estoy sobrecargado\")", () => {
      const r = applyOverrides(weekContexts({ [THU]: { exam: true, noHard: true } }), [ov(THU, THU, { load: "normal" })]);
      expect(r[THU]!.noHard).toBe(false);
      expect(r[THU]!.exam).toBe(false);
    });

    it("load: normal en un día con solo noHard (víspera de examen) lo quita", () => {
      const r = applyOverrides(weekContexts({ [WED]: { noHard: true } }), [ov(WED, WED, { load: "normal" })]);
      expect(r[WED]).toEqual({ ...EMPTY, noHard: false, exam: false });
    });

    it("load: high marca noHard y no toca exam", () => {
      const r = applyOverrides(
        weekContexts({ [THU]: { exam: true } }),
        [ov(WED, THU, { load: "high" })],
      );
      expect(r[WED]!.noHard).toBe(true);
      expect(r[WED]!.exam).toBe(false);
      expect(r[THU]!.noHard).toBe(true);
      expect(r[THU]!.exam).toBe(true);
    });
  });

  describe("noTraining", () => {
    it("noTraining: true bloquea el día", () => {
      const r = applyOverrides(weekContexts(), [ov(WED, WED, { noTraining: true })]);
      expect(r[WED]!.blocked).toBe(true);
    });

    it("noTraining: false desbloquea el día", () => {
      const r = applyOverrides(weekContexts({ [WED]: { blocked: true } }), [ov(WED, WED, { noTraining: false })]);
      expect(r[WED]!.blocked).toBe(false);
    });
  });

  it("busy nunca cambia, aunque el ajuste toque todos los campos", () => {
    const busy = [{ startMin: 540, endMin: 600 }, { startMin: 1080, endMin: 1200 }];
    const r = applyOverrides(
      weekContexts({ [WED]: { busy } }),
      [ov(WED, WED, { away: true, facilities: ["pool"], load: "high", noTraining: true })],
    );
    expect(r[WED]!.busy).toEqual(busy);
  });

  it("un ajuste completo deja el día exactamente como se espera", () => {
    const r = applyOverrides(
      weekContexts({ [THU]: { away: true, exam: true, noHard: true, busy: [{ startMin: 600, endMin: 660 }] } }),
      [ov(THU, THU, { away: false, facilities: ["pool"], load: "normal", noTraining: false })],
    );
    expect(r[THU]).toEqual({
      away: false, noHard: false, exam: false, busy: [{ startMin: 600, endMin: 660 }], facilities: ["pool"], blocked: false,
    });
  });

  describe("varios ajustes", () => {
    it("se aplican en el orden del arreglo: por campo gana el último", () => {
      const r = applyOverrides(weekContexts(), [ov(WED, THU, { away: true }), ov(THU, THU, { away: false })]);
      expect(r[WED]!.away).toBe(true);
      expect(r[THU]!.away).toBe(false);
    });

    it("el orden importa: invertir los ajustes invierte el resultado", () => {
      const r = applyOverrides(weekContexts(), [ov(THU, THU, { away: false }), ov(WED, THU, { away: true })]);
      expect(r[THU]!.away).toBe(true);
    });

    it("un ajuste posterior con el campo en null o ausente no deshace uno anterior", () => {
      const r = applyOverrides(weekContexts(), [
        ov(WED, WED, { away: true, facilities: ["pool"], noTraining: true }),
        ov(WED, WED, { away: null, facilities: null }),
        ov(WED, WED, { load: "high" }),
      ]);
      expect(r[WED]).toMatchObject({ away: true, facilities: ["pool"], blocked: true, noHard: true });
    });

    it("ajustes que tocan campos distintos del mismo día se combinan", () => {
      const r = applyOverrides(weekContexts({ [WED]: { away: true } }), [
        ov(WED, WED, { facilities: ["pool"] }),
        ov(WED, WED, { noTraining: true }),
      ]);
      expect(r[WED]).toMatchObject({ away: true, facilities: ["pool"], blocked: true });
    });

    it("load normal y después high: noHard queda en true y exam en false", () => {
      const r = applyOverrides(weekContexts({ [THU]: { exam: true, noHard: true } }), [
        ov(THU, THU, { load: "normal" }),
        ov(THU, THU, { load: "high" }),
      ]);
      expect(r[THU]).toMatchObject({ noHard: true, exam: false });
    });
  });

  describe("ajustes inválidos", () => {
    it("dateTo < dateFrom se ignora sin lanzar", () => {
      const ctx = weekContexts();
      expect(() => applyOverrides(ctx, [ov(THU, WED, { away: true })])).not.toThrow();
      expect(applyOverrides(ctx, [ov(THU, WED, { away: true })])).toEqual(ctx);
    });

    it("fechas inválidas se ignoran sin lanzar", () => {
      const ctx = weekContexts();
      const bad = [
        ov("no-es-fecha", THU, { away: true }),
        ov(WED, "2026-02-30", { away: true }),
        ov("", "", { noTraining: true }),
      ];
      expect(() => applyOverrides(ctx, bad)).not.toThrow();
      expect(applyOverrides(ctx, bad)).toEqual(ctx);
    });

    it("un ajuste inválido no impide aplicar los válidos del mismo arreglo", () => {
      const r = applyOverrides(weekContexts(), [ov(THU, WED, { away: true }), ov(WED, WED, { noTraining: true })]);
      expect(r[WED]).toMatchObject({ away: false, blocked: true });
      expect(r[THU]!.away).toBe(false);
    });
  });
});

describe("applyCalendar — v2: ajustes del usuario y deportes (fase 2c)", () => {
  const ALL_EVENINGS: AvailabilitySlot[] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "18:00", endTime: "22:00" }));
  const baseConstraints = (extra: Partial<Constraints> = {}): Constraints => ({
    weekStart: WEEK[0]!,
    fromDate: WEEK[0]!,
    availableDates: [...WEEK],
    maxWeeklyLoad: 1000,
    minRestDays: 1,
    maxConsecutiveHardDays: 2,
    carryHardStreak: 0,
    ...extra,
  });
  const CATALOG = [
    { sportId: "swimming", requirements: ["pool"] },
    { sportId: "tennis", requirements: ["court", "partner"] },
    { sportId: "running" },
    { sportId: "boxeo", requirements: ["partner"] },
  ];
  const sorted = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort();

  describe("días bloqueados (noTraining)", () => {
    it("una fecha con blocked se quita de availableDates", () => {
      const r = applyCalendar(baseConstraints(), weekContexts({ "2026-12-09": { blocked: true } }), ALL_EVENINGS, CATALOG);
      expect(r.availableDates).toEqual(WEEK.filter((d) => d !== "2026-12-09"));
    });

    it("también se quita sin pasar deportes (no depende del 4º parámetro)", () => {
      const r = applyCalendar(baseConstraints(), weekContexts({ "2026-12-09": { blocked: true } }), ALL_EVENINGS);
      expect(r.availableDates).not.toContain("2026-12-09");
    });

    it("una fecha bloqueada que no estaba disponible sigue sin aparecer (nunca agrega)", () => {
      const c = baseConstraints({ availableDates: ["2026-12-07", "2026-12-08"] });
      const r = applyCalendar(c, weekContexts({ "2026-12-08": { blocked: true } }), ALL_EVENINGS, CATALOG);
      expect(r.availableDates).toEqual(["2026-12-07"]);
    });
  });

  describe("placeBoundSports", () => {
    it("se completa con los deportes que necesitan piscina o cancha (partner no cuenta)", () => {
      const r = applyCalendar(baseConstraints(), weekContexts(), ALL_EVENINGS, CATALOG);
      expect(sorted(r.placeBoundSports)).toEqual(sorted(placeBoundSportsOf(CATALOG)));
      expect(sorted(r.placeBoundSports)).toEqual(["swimming", "tennis"]);
    });

    it("se une con los que ya traían las restricciones, sin duplicados", () => {
      const c = baseConstraints({ placeBoundSports: ["padel", "swimming"] });
      const r = applyCalendar(c, weekContexts(), ALL_EVENINGS, CATALOG);
      expect(sorted(r.placeBoundSports)).toEqual(["padel", "swimming", "tennis"]);
    });
  });

  describe("awayAllowedSports", () => {
    it("en un día fuera con piscina se permite natación, pero no tenis", () => {
      const ctx = weekContexts({ "2026-12-12": { away: true, facilities: ["pool"] } });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(r.awayAllowedSports?.["2026-12-12"]).toEqual(["swimming"]);
    });

    it("en un día fuera con cancha se permite tenis (el compañero no es un lugar)", () => {
      const ctx = weekContexts({ "2026-12-12": { away: true, facilities: ["court"] } });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(r.awayAllowedSports?.["2026-12-12"]).toEqual(["tennis"]);
    });

    it("con piscina y cancha se permiten ambos", () => {
      const ctx = weekContexts({ "2026-12-12": { away: true, facilities: ["pool", "court"] } });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(sorted(r.awayAllowedSports?.["2026-12-12"])).toEqual(["swimming", "tennis"]);
    });

    it("cada fecha fuera tiene su propia lista según sus lugares", () => {
      const ctx = weekContexts({
        "2026-12-11": { away: true, facilities: ["court"] },
        "2026-12-12": { away: true, facilities: ["pool"] },
      });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(r.awayAllowedSports?.["2026-12-11"]).toEqual(["tennis"]);
      expect(r.awayAllowedSports?.["2026-12-12"]).toEqual(["swimming"]);
    });

    it("un deporte con dos lugares requeridos necesita ambos", () => {
      const triathlon = [{ sportId: "acuatlon", requirements: ["pool", "court"] }];
      const ctx = weekContexts({
        "2026-12-11": { away: true, facilities: ["pool"] },
        "2026-12-12": { away: true, facilities: ["pool", "court"] },
      });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, triathlon);
      expect(r.awayAllowedSports?.["2026-12-11"] ?? []).toEqual([]);
      expect(r.awayAllowedSports?.["2026-12-12"]).toEqual(["acuatlon"]);
    });

    it("una fecha fuera sin lugares no aparece (o aparece con lista vacía)", () => {
      const ctx = weekContexts({ "2026-12-12": { away: true } });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(r.awayAllowedSports?.["2026-12-12"] ?? []).toEqual([]);
    });

    it("una fecha que no está fuera de casa no aparece aunque tenga lugares", () => {
      const ctx = weekContexts({
        "2026-12-10": { facilities: ["pool"] },
        "2026-12-12": { away: true, facilities: ["pool"] },
      });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(r.awayAllowedSports?.["2026-12-10"]).toBeUndefined();
      expect(r.awayAllowedSports?.["2026-12-12"]).toEqual(["swimming"]);
    });

    it("fechas fuera de la semana no aparecen", () => {
      const ctx: Record<string, DayContext> = {
        ...weekContexts({ "2026-12-12": { away: true, facilities: ["pool"] } }),
        "2026-12-14": { ...EMPTY, away: true, facilities: ["pool"] },
      };
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, CATALOG);
      expect(Object.keys(r.awayAllowedSports ?? {})).toEqual(["2026-12-12"]);
    });
  });

  describe("carga con ajustes", () => {
    it("un examen marcado como carga normal (exam=false por ajuste) ya no baja la carga si era el único", () => {
      const ctx = applyOverrides(
        dayContexts([dayEv("exam", "2026-12-10")], WEEK),
        [ov("2026-12-10", "2026-12-10", { load: "normal" })],
      );
      const r = applyCalendar(baseConstraints({ maxWeeklyLoad: 1000 }), ctx, ALL_EVENINGS, CATALOG);
      expect(r.maxWeeklyLoad).toBe(1000);
      expect(r.noHardDates ?? []).not.toContain("2026-12-10");
    });

    it("si queda otro examen sin ajustar, la carga sigue bajando", () => {
      const ctx = applyOverrides(
        dayContexts([dayEv("exam", "2026-12-08"), dayEv("exam", "2026-12-10")], WEEK),
        [ov("2026-12-10", "2026-12-10", { load: "normal" })],
      );
      const r = applyCalendar(baseConstraints({ maxWeeklyLoad: 1000 }), ctx, ALL_EVENINGS, CATALOG);
      expect(r.maxWeeklyLoad).toBe(Math.round(1000 * RULES.examWeekLoadFactor));
    });
  });

  describe("compatibilidad sin el 4º parámetro", () => {
    it("sin deportes no inventa placeBoundSports ni awayAllowedSports", () => {
      const ctx = weekContexts({ "2026-12-12": { away: true, facilities: ["pool"] } });
      const r = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS);
      expect(r.placeBoundSports ?? []).toEqual([]);
      expect(Object.values(r.awayAllowedSports ?? {}).flat()).toEqual([]);
      expect(r.awayDates).toEqual(["2026-12-12"]);
    });

    it("sin deportes conserva los placeBoundSports que ya traían las restricciones", () => {
      const r = applyCalendar(baseConstraints({ placeBoundSports: ["swimming"] }), weekContexts(), ALL_EVENINGS);
      expect(r.placeBoundSports).toEqual(["swimming"]);
    });

    it("sin deportes, el resto del cálculo es igual que con una lista vacía", () => {
      const ctx = weekContexts({ "2026-12-09": { noHard: true, exam: true }, "2026-12-12": { away: true } });
      const a = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS);
      const b = applyCalendar(baseConstraints(), ctx, ALL_EVENINGS, []);
      expect(a.availableDates).toEqual(b.availableDates);
      expect(a.maxWeeklyLoad).toBe(b.maxWeeklyLoad);
      expect(a.awayDates).toEqual(b.awayDates);
      expect(a.noHardDates).toEqual(b.noHardDates);
    });
  });
});

describe("suggestKind", () => {
  it.each([
    ["Examen", "exam"],
    ["Exámenes 2026-2", "exam"],
    ["Interrogaciones", "quiz"],
    ["Mis pruebas", "quiz"],
    ["Pruebas de la U", "quiz"],
    ["Clases y pruebas", "mixed"],
    ["Exámenes y pruebas", "mixed"],
    ["prueba@gmail.com", "mixed"],
    ["Casa", "mixed"],
    ["", "mixed"],
  ])("%s → %s", (name, kind) => expect(suggestKind(name)).toBe(kind));
});
