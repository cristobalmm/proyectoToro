import { describe, expect, it } from "vitest";
import { metricSlides, type MetricsInput } from "./metric-slides";

const base: MetricsInput = {
  theme: "swimming",
  consistency: { activeDays: 2, targetDays: 3, met: false },
  streak: 4,
  effort: { points: 820, avgPrev4: 700, weeksCounted: 4 },
  swim: { weekMeters: 1500, monthMeters: 4200, recentSecPer100m: 160, recentCount: 3, bestSecPer100m: 150, trendSecPer100m: -8 },
  swimMeters: { current: 1500, avgPrev4: 2000, weeksCounted: 4 },
  sportName: "Natación",
  minutes: { sessions: 1, minutesByIntensity: { easy: 0, moderate: 60, hard: 30 } },
  minutesCmp: { current: 90, avgPrev4: 60, weeksCounted: 2 },
  run: { weekMeters: 12400, monthMeters: 41000, recentSecPerKm: 330, recentCount: 3, bestSecPerKm: 310, trendSecPerKm: -8 },
  runMeters: { current: 12400, avgPrev4: 10000, weeksCounted: 4 },
  hike: { weekElevationM: 650, monthElevationM: 1800, weekMeters: 6100, weekSessions: 2, weekWithoutElevation: 1 },
  hikeElevation: { current: 650, avgPrev4: 1300, weeksCounted: 3 },
};

describe("metricSlides", () => {
  it("constancia: días, racha y proporción", () => {
    const [c] = metricSlides(base);
    expect(c).toMatchObject({ value: "2 de 3", mark: "Racha: 4 semanas" });
    expect(c!.ratio).toBeCloseTo(2 / 3);
  });

  it("esfuerzo: sin semanas previas lo dice y no llena", () => {
    const [, e] = metricSlides({ ...base, effort: { points: 300, avgPrev4: null, weeksCounted: 0 } });
    expect(e).toMatchObject({ value: "300", ratio: 0, mark: "Sin semanas previas para comparar" });
  });

  it("natación: ritmo, metros y tendencia en palabras (nunca el signo)", () => {
    const [, , p] = metricSlides(base);
    expect(p).toMatchObject({ value: "2:40", label: "ritmo por 100 m" });
    expect(p!.mark).toBe("1.500 m esta semana · 8 s más rápido que el mes anterior");
    expect(p!.ratio).toBe(0.75);
    expect(p!.description).not.toContain("-8");
  });

  it("natación sin distancia: pide anotarla en vez de inventar un ritmo", () => {
    const [, , p] = metricSlides({ ...base, swim: { ...base.swim, recentSecPer100m: null, recentCount: 0, trendSecPer100m: null } });
    expect(p).toMatchObject({ value: "—", label: "anota la distancia para ver tu ritmo" });
  });

  it("tenis: minutos por intensidad y cancha llena al pasar el promedio", () => {
    const [, , p] = metricSlides({ ...base, theme: "tennis", sportName: "Tenis" });
    expect(p).toMatchObject({ value: "90", ratio: 1, mark: "Suave 0 · moderada 60 · exigente 30 min", label: "min de tenis esta semana" });
    expect(p!.info.how[1]).toBe("La cancha se termina de trazar al alcanzar tu promedio a esta altura de la semana: 60 min.");
  });

  it.each([
    ["football", "Fútbol", "min de fútbol esta semana", "La cancha se termina de trazar"],
    ["gym", "Gimnasio", "min de gimnasio esta semana", "La barra queda cargada"],
    ["bodyweight", "Peso corporal", "min de peso corporal esta semana", "La colchoneta se desenrolla entera"],
  ] as const)("%s: lámina común de minutos, con la frase de su dibujo", (theme, sportName, label, fills) => {
    const [, e, p] = metricSlides({ ...base, theme, sportName });
    expect(p!.label).toBe(label);
    expect(p!.description).toContain(`Rendimiento en ${sportName.toLocaleLowerCase("es-CL")}: 90 minutos`);
    expect(p!.info.how[1]).toContain(fills);
    expect(e!.info.how).toContain(`${fills} al alcanzar tu promedio.`);
  });

  it("esfuerzo: el (i) explica de dónde sale el MET en cada deporte", () => {
    const [, e] = metricSlides(base);
    expect(e!.info.how).toContain(
      "Natación y trote con distancia: el MET sale de tu velocidad; trekking con distancia y desnivel, de la pendiente. Si no, sale de la intensidad que anotaste.",
    );
  });

  it("minutos: el texto alternativo dice contra qué se llena el dibujo", () => {
    const [, , p] = metricSlides({ ...base, theme: "football", sportName: "Fútbol" });
    expect(p!.description).toBe("Rendimiento en fútbol: 90 minutos esta semana, 30 de ellos a intensidad exigente; tu promedio a esta altura es 60 min.");
  });

  it("sin semanas previas: el dibujo no se completa y lo explica", () => {
    const [, , p] = metricSlides({ ...base, theme: "gym", sportName: "Gimnasio", minutesCmp: { current: 40, avgPrev4: null, weeksCounted: 0 } });
    expect(p!.ratio).toBe(0);
    expect(p!.info.how[1]).toContain("Cuando tengas semanas anteriores");
  });

  it("cada lámina tiene un (i) completo", () => {
    for (const s of metricSlides(base)) {
      expect(s.info.what.length).toBeGreaterThan(20);
      expect(s.info.how.length).toBeGreaterThan(0);
      expect(s.info.limits.length).toBeGreaterThan(0);
    }
  });
});

describe("lámina de trote (ADR 0019 §5, paso 3b)", () => {
  const run = (extra: Partial<MetricsInput> = {}) => metricSlides({ ...base, theme: "running", sportName: "Trote", ...extra })[2]!;

  it("ritmo por km, km de la semana y tendencia; la pista se completa con tus km promedio", () => {
    const p = run();
    expect(p).toMatchObject({ value: "5:30", label: "ritmo por km", ratio: 1, mark: "12,4 km esta semana · 8 s/km más rápido que el mes anterior" });
    expect(p.description).toBe(
      "Rendimiento en trote: ritmo de 5:30 por kilómetro en tus últimas 3 salidas, 12,4 km esta semana; tu promedio a esta altura es 10 km, 8 s/km más rápido que el mes anterior.",
    );
    expect(p.info.how).toContain("Completas la vuelta a la pista al alcanzar tus kilómetros promedio a esta altura de la semana: 10 km.");
  });
  it("sin distancia anotada no inventa ritmo", () => {
    const p = run({ run: { ...base.run, recentSecPerKm: null, recentCount: 0, weekMeters: 0 }, runMeters: { current: 0, avgPrev4: null, weeksCounted: 0 } });
    expect(p).toMatchObject({ value: "—", label: "anota la distancia para ver tu ritmo", ratio: 0, mark: "0 km esta semana · sin semanas previas con distancia" });
  });
  it("más lento lo dice igual de claro", () => {
    expect(run({ run: { ...base.run, trendSecPerKm: 12 } }).mark).toBe("12,4 km esta semana · 12 s/km más lento que el mes anterior");
  });
});

describe("lámina de trekking (ADR 0019 §5, paso 3b)", () => {
  const hike = (extra: Partial<MetricsInput> = {}) => metricSlides({ ...base, theme: "hiking", sportName: "Trekking", ...extra })[2]!;

  it("desnivel de la semana contra tu promedio; cuenta aparte las salidas sin desnivel", () => {
    const p = hike();
    expect(p).toMatchObject({ value: "650", label: "m de desnivel esta semana", ratio: 0.5, mark: "6,1 km esta semana · 1 salida sin desnivel" });
    expect(p.description).toBe(
      "Rendimiento en trekking: 650 metros de desnivel y 6,1 km esta semana; tu promedio a esta altura es 1.300 m; 1 de 2 salidas sin desnivel anotado.",
    );
    expect(p.info.how).toContain("Llegas a la cumbre al alcanzar tu desnivel promedio a esta altura de la semana: 1.300 m.");
  });
  it("si ninguna salida tiene desnivel, pide anotarlo en vez de mostrar 0", () => {
    const p = hike({ hike: { weekElevationM: 0, monthElevationM: 0, weekMeters: 8000, weekSessions: 2, weekWithoutElevation: 2 } });
    expect(p).toMatchObject({ value: "—", label: "anota el desnivel para ver cuánto subiste", mark: "8 km esta semana · 2 salidas sin desnivel" });
    expect(p.description).toBe("Rendimiento en trekking: sin desnivel anotado; 8 km esta semana.");
  });
  it("sin salidas esta semana muestra 0", () => {
    const p = hike({ hike: { weekElevationM: 0, monthElevationM: 0, weekMeters: 0, weekSessions: 0, weekWithoutElevation: 0 } });
    expect(p).toMatchObject({ value: "0", mark: "0 km esta semana" });
  });
});

describe("láminas — bordes de texto", () => {
  it("trekking sin semanas previas lo dice en la marca", () => {
    const p = metricSlides({ ...base, theme: "hiking", sportName: "Trekking", hikeElevation: { current: 650, avgPrev4: null, weeksCounted: 0 } })[2]!;
    expect(p.mark).toBe("6,1 km esta semana · 1 salida sin desnivel · sin semanas previas con desnivel");
    expect(p.ratio).toBe(0);
  });
  it("una sola salida: singular", () => {
    const p = metricSlides({ ...base, theme: "running", sportName: "Trote", run: { ...base.run, recentCount: 1 } })[2]!;
    expect(p.description).toContain("por kilómetro en tu última salida,");
  });
  it("mismo ritmo que el mes anterior", () => {
    const p = metricSlides({ ...base, theme: "running", sportName: "Trote", run: { ...base.run, trendSecPerKm: 0 } })[2]!;
    expect(p.mark).toBe("12,4 km esta semana · mismo ritmo que el mes anterior");
  });
});

describe("gimnasio: lámina de volumen (ADR 0019, paso 5b)", () => {
  const gymBase = { ...base, theme: "gym" as const, sportName: "Gimnasio" };
  it("con volumen: kg de la semana contra tu promedio a esta altura", () => {
    const [, , p] = metricSlides({
      ...gymBase,
      gym: { volume: { current: 5200.5, avgPrev4: 4000, weeksCounted: 4 }, counts: { weekSessions: 3, withVolume: 2, bodyweightOnly: 0, notLogged: 1 } },
    });
    expect(p).toMatchObject({
      value: "5.201",
      label: "kg de volumen esta semana",
      ratio: 1,
      mark: "3 sesiones esta semana · 1 sin ejercicios anotados",
    });
    expect(p!.description).toBe("Rendimiento en gimnasio: 5.201 kg de volumen esta semana; tu promedio a esta altura es 4.000 kg; de 3 sesiones, 1 sin ejercicios anotados.");
    expect(p!.info.how[1]).toBe("La barra queda cargada al alcanzar tu promedio a esta altura de la semana: 4.000 kg.");
  });
  it("esta semana sin ejercicios anotados, pero con volumen antes: lo dice", () => {
    const [, , p] = metricSlides({
      ...gymBase,
      gym: { volume: { current: 0, avgPrev4: 3000, weeksCounted: 2 }, counts: { weekSessions: 1, withVolume: 0, bodyweightOnly: 0, notLogged: 1 } },
    });
    expect(p).toMatchObject({ value: "—", label: "anota tus ejercicios para ver tu volumen", ratio: 0 });
  });
  it("esta semana solo peso corporal: no pide anotar, dice que no suman", () => {
    const [, , p] = metricSlides({
      ...gymBase,
      gym: { volume: { current: 0, avgPrev4: 3000, weeksCounted: 2 }, counts: { weekSessions: 1, withVolume: 0, bodyweightOnly: 1, notLogged: 0 } },
    });
    expect(p).toMatchObject({ value: "—", label: "esta semana, solo ejercicios con tu peso corporal" });
  });
  it("un promedio en 0 no se usa como referencia", () => {
    const [, , p] = metricSlides({
      ...gymBase,
      gym: { volume: { current: 900, avgPrev4: 0, weeksCounted: 4 }, counts: { weekSessions: 1, withVolume: 1, bodyweightOnly: 0, notLogged: 0 } },
    });
    expect(p!.ratio).toBe(0);
    expect(p!.mark).toBe("1 sesión esta semana · sin semanas recientes con volumen");
  });
  it("nunca anotaste ejercicios con kg: sigue la lámina de minutos", () => {
    const [, , p] = metricSlides({
      ...gymBase,
      gym: { volume: { current: 0, avgPrev4: null, weeksCounted: 0 }, counts: { weekSessions: 2, withVolume: 0, bodyweightOnly: 0, notLogged: 2 } },
    });
    expect(p!.label).toBe("min de gimnasio esta semana");
  });
});
