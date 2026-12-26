import { describe, expect, it } from "vitest";
import type { Achievements } from "@coach/core";
import { achievementsView, cardAchievementsView, milestoneTitle, progressText, shortDate } from "./achievements-text";

const empty: Achievements = { earned: [], next: [], records: [], currentStreak: 0 };

describe("achievementsView", () => {
  it("títulos de cada hito", () => {
    expect(milestoneTitle({ kind: "streak", weeks: 4 })).toBe("4 semanas seguidas cumpliendo tu meta");
    expect(milestoneTitle({ kind: "hours", hours: 1000 })).toBe("1.000 horas entrenando");
    expect(milestoneTitle({ kind: "distance", sportId: "swimming", km: 25 })).toBe("25 km nadados");
    expect(milestoneTitle({ kind: "distance", sportId: "running", km: 10 })).toBe("10 km trotados");
    expect(milestoneTitle({ kind: "elevation", meters: 5000 })).toBe("5.000 m de desnivel subidos");
  });
  it("fecha corta", () => {
    expect(shortDate("2026-11-30")).toBe("30 nov 2026");
  });
  it("próximos con lo que falta y su barra", () => {
    const v = achievementsView(
      {
        ...empty,
        next: [
          { milestone: { kind: "streak", weeks: 8 }, current: 7, target: 8, remaining: 1 },
          { milestone: { kind: "hours", hours: 50 }, current: 42.3, target: 50, remaining: 7.7 },
        ],
      },
      false,
    );
    expect(v.next).toEqual([
      { key: "streak--8", title: "8 semanas seguidas cumpliendo tu meta", progress: "Llevas 7 semanas; te falta 1 semana.", ratio: 7 / 8 },
      { key: "hours--50", title: "50 horas entrenando", progress: "Llevas 42,3 h; te faltan 7,7 h.", ratio: 42.3 / 50 },
    ]);
  });
  it("conseguidos: los más recientes primero", () => {
    const v = achievementsView(
      {
        ...empty,
        earned: [
          { milestone: { kind: "streak", weeks: 2 }, date: "2026-10-04" },
          { milestone: { kind: "hours", hours: 10 }, date: "2026-11-30" },
        ],
      },
      false,
    );
    expect(v.earned.map((e) => [e.title, e.date])).toEqual([
      ["10 horas entrenando", "30 nov 2026"],
      ["2 semanas seguidas cumpliendo tu meta", "4 oct 2026"],
    ]);
  });
  it("récords: con anterior, sin anterior, cerro y gimnasio", () => {
    const v = achievementsView(
      {
        ...empty,
        records: [
          { kind: "swim_pace", secPer100m: 125, distanceM: 1500, date: "2026-11-30", previousSecPer100m: 130, count: 4 },
          { kind: "run_pace", secPerKm: 330, distanceM: 5000, date: "2026-11-20", previousSecPerKm: null, count: 1 },
          { kind: "route_time", route: "Cerro Manquehue", durationMin: 200, date: "2026-11-15", previousMin: 240, times: 3, assumed: false },
          { kind: "gym_weight", exercise: "Sentadilla", kg: 82.5, date: "2026-12-01", days: 3 },
        ],
      },
      false,
    );
    expect(v.records.map((r) => ({ title: r.title, value: r.value, detail: r.detail }))).toEqual([
      { title: "Mejor ritmo nadando", value: "2:05 /100 m", detail: "1.500 m el 30 nov 2026. Antes: 2:10 /100 m. Solo cuentan sesiones de 1 km o más." },
      {
        title: "Mejor ritmo trotando",
        value: "5:30 /km",
        detail: "5 km el 20 nov 2026. Es tu única salida de 3 km o más: la próxima, a superarla.",
      },
      { title: "Mejor tiempo en Cerro Manquehue", value: "3 h 20 min", detail: "El 15 nov 2026. Antes: 4 h en una salida comparable. Lo has subido 3 veces." },
      { title: "Mejor peso en sentadilla", value: "82,5 kg", detail: "El 1 dic 2026: tu mejor marca entre 3 días con kg anotados." },
    ]);
  });
});

describe("achievementsView — revisión", () => {
  it("primera sesión fue la mejor y hubo otras: no dice 'única'", () => {
    const v = achievementsView(
      { ...empty, records: [{ kind: "swim_pace", secPer100m: 120, distanceM: 1000, date: "2026-11-02", previousSecPer100m: null, count: 3 }] },
      false,
    );
    expect(v.records[0]!.detail).toBe("1.000 m el 2 nov 2026. Ninguna de tus otras 2 sesiones de 1 km o más la superó.");
  });
  it("con una sola sesión más: concordancia en singular", () => {
    const v = achievementsView(
      { ...empty, records: [{ kind: "run_pace", secPerKm: 300, distanceM: 3000, date: "2026-11-02", previousSecPerKm: null, count: 2 }] },
      false,
    );
    expect(v.records[0]!.detail).toBe("3 km el 2 nov 2026. Tu otra salida de 3 km o más no la superó.");
  });
  it("cerro supuesto comparable: lo dice", () => {
    const v = achievementsView(
      { ...empty, records: [{ kind: "route_time", route: "Manquehue", durationMin: 200, date: "2026-11-15", previousMin: 240, times: 2, assumed: true }] },
      false,
    );
    expect(v.records[0]!.detail).toContain("no pudimos confirmar que fuera la misma ruta");
  });
  it("gimnasio con un solo día", () => {
    const v = achievementsView({ ...empty, records: [{ kind: "gym_weight", exercise: "Remo", kg: 30, date: "2026-11-15", days: 1 }] }, false);
    expect(v.records[0]!.detail).toBe("El 15 nov 2026. Es el único día que lo anotaste con kg.");
  });
  it("menos de una hora para el hito: en minutos", () => {
    const v = achievementsView({ ...empty, next: [{ milestone: { kind: "hours", hours: 25 }, current: 24.9, target: 25, remaining: 0.1 }] }, false);
    expect(v.next[0]!.progress).toBe("Llevas 24,9 h; te faltan 6 min.");
  });
});

describe("cardAchievementsView (destacado en la tarjeta)", () => {
  it("nada que destacar: null", () => {
    expect(cardAchievementsView({ milestones: [], records: [] })).toBeNull();
  });
  it("hitos y récords con su antes", () => {
    expect(
      cardAchievementsView({
        milestones: [{ kind: "hours", hours: 10 }, { kind: "streak", weeks: 4 }],
        records: [
          { kind: "swim_pace", secPer100m: 123, distanceM: 1500, date: "2026-12-03", previousSecPer100m: 126, count: 4 },
          { kind: "route_time", route: "Manquehue", durationMin: 200, date: "2026-12-03", previousMin: 240, times: 2, assumed: true },
        ],
      }),
    ).toEqual({
      title: "¡4 logros!",
      lines: [
        "Llegaste a 10 horas entrenando en total.",
        "Lograste 4 semanas seguidas cumpliendo tu meta.",
        "Nuevo récord: tu mejor ritmo nadando, 2:03 /100 m (antes 2:06).",
        "Nuevo récord en Manquehue: 3 h 20 min (antes 4 h), frente a una salida con el mismo nombre que no pudimos confirmar como la misma ruta.",
      ],
    });
  });
  it("un solo logro; un ritmo sin anterior no se celebra como récord", () => {
    expect(
      cardAchievementsView({
        milestones: [{ kind: "distance", sportId: "running", km: 50 }],
        records: [{ kind: "run_pace", secPerKm: 300, distanceM: 5000, date: "2026-12-03", previousSecPerKm: null, count: 1 }],
      }),
    ).toEqual({ title: "¡Un logro!", lines: ["Ya sumas 50 km trotados en total."] });
  });
});

describe("hitos por sesiones (ADR 0041)", () => {
  it("dice las sesiones de cada deporte y cuántas faltan", () => {
    expect(milestoneTitle({ kind: "sessions", sport: "tennis", count: 5 })).toBe("5 sesiones de tenis");
    expect(milestoneTitle({ kind: "sessions", sport: "strength", count: 25 })).toBe("25 sesiones de fuerza");
    const next = (current: number, remaining: number) => progressText({ milestone: { kind: "sessions", sport: "football", count: 5 }, current, target: 5, remaining });
    expect(next(1, 4)).toBe("Llevas 1 sesión; te faltan 4.");
    expect(next(4, 1)).toBe("Llevas 4 sesiones; te falta 1.");
  });
});
