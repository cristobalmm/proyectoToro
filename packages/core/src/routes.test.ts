import { describe, expect, it } from "vitest";
import {
  cleanRouteName,
  comparableRoute,
  MAX_ROUTE_NAME,
  ROUTE_TOLERANCE,
  routeComparison,
  routeKey,
  type RouteFact,
} from "./routes";
import { addDays } from "./dates";
import type { SessionLog } from "./types";

// "Hoy" (fecha de la caminata recién registrada): miércoles 2026-12-09.
const S = "2026-12-09";
const daysAgo = (n: number) => addDays(S, -n);

const log = (date: string, sportId: string, durationMin: number, extra: Partial<SessionLog> = {}): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
  ...extra,
});
const hike = (n: number, durationMin: number, routeName: string | undefined = "Cerro Manquehue", extra: Partial<SessionLog> = {}): SessionLog =>
  log(daysAgo(n), "hiking", durationMin, routeName === undefined ? extra : { routeName, ...extra });

type Session = Parameters<typeof routeComparison>[0];
const session = (durationMin: number, extra: Partial<Session> = {}): Session => ({
  date: S,
  sportId: "hiking",
  durationMin,
  routeName: "Cerro Manquehue",
  ...extra,
});

describe("constantes", () => {
  it("el nombre de ruta tiene como máximo 60 caracteres", () => {
    expect(MAX_ROUTE_NAME).toBe(60);
  });

  it("la tolerancia para comparar rutas es 10 %", () => {
    expect(ROUTE_TOLERANCE).toBe(0.1);
  });
});

describe("cleanRouteName", () => {
  it("recorta los espacios de los extremos y junta los internos en uno solo", () => {
    expect(cleanRouteName("  Cerro   Manquehue ")).toBe("Cerro Manquehue");
  });

  it("trata tabs y saltos de línea como espacios", () => {
    expect(cleanRouteName("\tCerro\n\nManquehue\t \r\n")).toBe("Cerro Manquehue");
  });

  it("conserva mayúsculas y tildes", () => {
    expect(cleanRouteName("Cañón del MAIPO")).toBe("Cañón del MAIPO");
    expect(cleanRouteName("  Cerro Pochoco  ")).toBe("Cerro Pochoco");
  });

  it("un nombre ya limpio queda igual", () => {
    expect(cleanRouteName("Manquehue")).toBe("Manquehue");
  });

  it.each([
    ["vacío", ""],
    ["solo espacios", "     "],
    ["solo tabs y saltos de línea", "\t\n \r\n"],
  ])("devuelve null si queda vacío (%s)", (_label, raw) => {
    expect(cleanRouteName(raw)).toBeNull();
  });

  it("acepta exactamente 60 caracteres", () => {
    const name = "a".repeat(60);
    expect(cleanRouteName(name)).toBe(name);
  });

  it("rechaza 61 caracteres", () => {
    expect(cleanRouteName("a".repeat(61))).toBeNull();
  });

  it("cuenta el largo después de limpiar los espacios (60 + espacios sobrantes es válido)", () => {
    const name = "a".repeat(30) + "     " + "b".repeat(29); // limpio: 30 + 1 + 29 = 60
    expect(cleanRouteName(`   ${name}   `)).toBe("a".repeat(30) + " " + "b".repeat(29));
  });

  it("cuenta caracteres, no unidades UTF-16: 60 letras con tilde son válidas", () => {
    expect(cleanRouteName("Á".repeat(60))).toBe("Á".repeat(60));
    expect(cleanRouteName("Á".repeat(61))).toBeNull();
  });

  it("un emoji cuenta como un carácter", () => {
    const name = "🏔".repeat(60);
    expect(cleanRouteName(name)).toBe(name);
    expect(cleanRouteName("🏔".repeat(61))).toBeNull();
  });
});

describe("routeKey", () => {
  it("ignora mayúsculas, tildes y espacios repetidos", () => {
    const k = routeKey("Cerro Manquehue");
    expect(routeKey("cerro  manquehue")).toBe(k);
    expect(routeKey("CERRO MANQUÉHUE")).toBe(k);
    expect(routeKey("  Cerro\tManquehue\n")).toBe(k);
  });

  it("devuelve la clave en minúsculas y sin tildes", () => {
    expect(routeKey("  Cerro   MANQUÉHUE ")).toBe("cerro manquehue");
  });

  it("la ñ se vuelve n (se acepta que 'Cañón' y 'canon' sean la misma ruta)", () => {
    expect(routeKey("Cañón")).toBe("canon");
    expect(routeKey("Cañón")).toBe(routeKey("canon"));
  });

  it("no quita palabras: 'Manquehue' y 'Cerro Manquehue' son rutas distintas", () => {
    expect(routeKey("Manquehue")).not.toBe(routeKey("Cerro Manquehue"));
  });

  it("nombres distintos dan claves distintas", () => {
    expect(routeKey("Cerro Manquehue")).not.toBe(routeKey("Cerro Pochoco"));
  });
});

describe("comparableRoute", () => {
  it("con distancia y desnivel dentro del 10 % es comparable y verificado (assumed false)", () => {
    expect(comparableRoute({ distanceM: 10000, elevationGainM: 800 }, { distanceM: 9500, elevationGainM: 760 })).toEqual({
      comparable: true,
      assumed: false,
    });
  });

  it("exactamente 10 % de diferencia en distancia es comparable (10000 vs 9000)", () => {
    expect(comparableRoute({ distanceM: 10000, elevationGainM: 500 }, { distanceM: 9000, elevationGainM: 500 })).toEqual({
      comparable: true,
      assumed: false,
    });
  });

  it("más de 10 % en distancia no es comparable (10000 vs 8999)", () => {
    expect(comparableRoute({ distanceM: 10000, elevationGainM: 500 }, { distanceM: 8999, elevationGainM: 500 })).toEqual({
      comparable: false,
      assumed: false,
    });
  });

  it("la diferencia se mide contra el mayor, sin importar el orden", () => {
    expect(comparableRoute({ distanceM: 9000 }, { distanceM: 10000 }).comparable).toBe(true);
    expect(comparableRoute({ distanceM: 8999 }, { distanceM: 10000 }).comparable).toBe(false);
  });

  it("exactamente 10 % en desnivel es comparable (1000 vs 900); más no (1000 vs 899)", () => {
    expect(comparableRoute({ distanceM: 5000, elevationGainM: 1000 }, { distanceM: 5000, elevationGainM: 900 }).comparable).toBe(true);
    expect(comparableRoute({ distanceM: 5000, elevationGainM: 1000 }, { distanceM: 5000, elevationGainM: 899 }).comparable).toBe(false);
  });

  it("desnivel distinto descarta aunque la distancia calce", () => {
    expect(comparableRoute({ distanceM: 8000, elevationGainM: 600 }, { distanceM: 8000, elevationGainM: 300 })).toEqual({
      comparable: false,
      assumed: false,
    });
  });

  it("distancia distinta descarta aunque el desnivel calce", () => {
    expect(comparableRoute({ distanceM: 8000, elevationGainM: 600 }, { distanceM: 4000, elevationGainM: 600 })).toEqual({
      comparable: false,
      assumed: false,
    });
  });

  it("desnivel 0 en ambos lados es igual (no divide por cero)", () => {
    expect(comparableRoute({ distanceM: 5000, elevationGainM: 0 }, { distanceM: 5000, elevationGainM: 0 })).toEqual({
      comparable: true,
      assumed: false,
    });
  });

  it("desnivel 0 vs 100 no es comparable", () => {
    expect(comparableRoute({ distanceM: 5000, elevationGainM: 0 }, { distanceM: 5000, elevationGainM: 100 })).toEqual({
      comparable: false,
      assumed: false,
    });
  });

  it("sin ningún dato en ambos lados es comparable, pero supuesto", () => {
    expect(comparableRoute({}, {})).toEqual({ comparable: true, assumed: true });
  });

  it("si falta el desnivel en un lado es comparable, pero supuesto", () => {
    expect(comparableRoute({ distanceM: 10000, elevationGainM: 800 }, { distanceM: 10000 })).toEqual({ comparable: true, assumed: true });
  });

  it("si falta la distancia en un lado es comparable, pero supuesto", () => {
    expect(comparableRoute({ elevationGainM: 800 }, { distanceM: 10000, elevationGainM: 800 })).toEqual({ comparable: true, assumed: true });
  });

  it("si la métrica que sí está en ambos lados no calza, no es comparable (y assumed es false)", () => {
    expect(comparableRoute({ distanceM: 10000 }, { distanceM: 5000 })).toEqual({ comparable: false, assumed: false });
    expect(comparableRoute({ distanceM: 10000, elevationGainM: 800 }, { elevationGainM: 200 })).toEqual({ comparable: false, assumed: false });
  });
});

describe("routeComparison — cuándo no aplica (null)", () => {
  const history = [hike(7, 150), hike(14, 142)];

  it("devuelve null si la sesión no es de trekking", () => {
    expect(routeComparison(session(130, { sportId: "running" }), history)).toBeNull();
    expect(routeComparison(session(30, { sportId: "swimming" }), history)).toBeNull();
  });

  it("devuelve null si la sesión no tiene nombre de ruta", () => {
    expect(routeComparison(session(130, { routeName: undefined }), history)).toBeNull();
  });

  it("devuelve null si el nombre queda vacío al limpiarlo", () => {
    expect(routeComparison(session(130, { routeName: "   \t " }), history)).toBeNull();
  });

  it("devuelve null si el nombre tiene más de 60 caracteres", () => {
    expect(routeComparison(session(130, { routeName: "a".repeat(61) }), history)).toBeNull();
  });

  it.each([
    ["duración 0", 0],
    ["duración negativa", -10],
    ["más de 600 minutos", 601],
    ["duración NaN", Number.NaN],
  ])("devuelve null si la sesión es inválida (%s)", (_label, durationMin) => {
    expect(routeComparison(session(durationMin), history)).toBeNull();
  });
});

describe("routeComparison — primera vez", () => {
  it("sin registros previos es la primera vez, con el nombre limpio", () => {
    expect(routeComparison(session(130, { routeName: "  Cerro   Manquehue " }), [])).toEqual<RouteFact>({
      kind: "first_time",
      name: "Cerro Manquehue",
    });
  });

  it("registros del mismo día no cuentan (la sesión nunca se compara consigo misma)", () => {
    const sameDay = [log(S, "hiking", 130, { routeName: "Cerro Manquehue" }), log(S, "hiking", 100, { routeName: "Cerro Manquehue" })];
    expect(routeComparison(session(130), sameDay)).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("registros posteriores a la sesión no cuentan", () => {
    const later = [log(addDays(S, 1), "hiking", 100, { routeName: "Cerro Manquehue" })];
    expect(routeComparison(session(130), later)).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("otros deportes con el mismo nombre de ruta se ignoran", () => {
    const others = [log(daysAgo(3), "running", 60, { routeName: "Cerro Manquehue" })];
    expect(routeComparison(session(130), others)).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("caminatas de otras rutas se ignoran", () => {
    const others = [hike(3, 90, "Cerro Pochoco"), hike(5, 100, "Manquehue")];
    expect(routeComparison(session(130), others)).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("caminatas sin nombre de ruta se ignoran", () => {
    expect(routeComparison(session(130), [log(daysAgo(3), "hiking", 90)])).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });

  it("registros previos inválidos se ignoran", () => {
    const invalid = [hike(3, 0), hike(5, -20), hike(6, 700)];
    expect(routeComparison(session(130), invalid)).toEqual({ kind: "first_time", name: "Cerro Manquehue" });
  });
});

describe("routeComparison — contra tu mejor tiempo", () => {
  it("tres subidas previas al Manquehue (150, 142, 160) y hoy 130 → 12 min más rápido que tu mejor", () => {
    const history = [hike(30, 150), hike(20, 142), hike(10, 160)];
    expect(routeComparison(session(130), history)).toEqual<RouteFact>({
      kind: "vs_best",
      name: "Cerro Manquehue",
      bestMin: 142,
      deltaMin: -12,
      comparable: 3,
      assumed: true, // sin distancia ni desnivel no se puede verificar
    });
  });

  it("más lento que tu mejor da delta positivo (mejor 142, hoy 155 → +13)", () => {
    const history = [hike(30, 150), hike(20, 142), hike(10, 160)];
    const fact = routeComparison(session(155), history);
    expect(fact).toMatchObject({ kind: "vs_best", bestMin: 142, deltaMin: 13, comparable: 3 });
  });

  it("igualar tu mejor da delta 0", () => {
    const fact = routeComparison(session(142), [hike(20, 142), hike(10, 160)]);
    expect(fact).toMatchObject({ kind: "vs_best", bestMin: 142, deltaMin: 0, comparable: 2 });
  });

  it("calza el nombre sin importar mayúsculas, tildes ni espacios", () => {
    const history = [hike(20, 150, "cerro  manquehue"), hike(10, 140, "CERRO MANQUÉHUE")];
    const fact = routeComparison(session(135, { routeName: "  Cerro Manquehue " }), history);
    expect(fact).toMatchObject({ kind: "vs_best", name: "Cerro Manquehue", bestMin: 140, deltaMin: -5, comparable: 2 });
  });

  it("el nombre del resultado es el de la sesión (limpio), no el de los registros previos", () => {
    const fact = routeComparison(session(120, { routeName: "cerro manquéhue" }), [hike(10, 140, "Cerro Manquehue")]);
    expect(fact).toMatchObject({ name: "cerro manquéhue" });
  });

  it("con distancia y desnivel verificados en todas, assumed es false", () => {
    const m = { distanceM: 8000, elevationGainM: 850 };
    const history = [hike(20, 150, "Cerro Manquehue", m), hike(10, 140, "Cerro Manquehue", { distanceM: 8200, elevationGainM: 830 })];
    expect(routeComparison(session(130, m), history)).toEqual<RouteFact>({
      kind: "vs_best",
      name: "Cerro Manquehue",
      bestMin: 140,
      deltaMin: -10,
      comparable: 2,
      assumed: false,
    });
  });

  it("basta con un registro comparable no verificado para que assumed sea true", () => {
    const m = { distanceM: 8000, elevationGainM: 850 };
    const history = [hike(20, 150, "Cerro Manquehue", m), hike(10, 145, "Cerro Manquehue", { distanceM: 8000 })];
    expect(routeComparison(session(130, m), history)).toMatchObject({ kind: "vs_best", comparable: 2, assumed: true });
  });

  it("si la sesión no trae distancia ni desnivel, assumed es true aunque los previos sí traigan", () => {
    const m = { distanceM: 8000, elevationGainM: 850 };
    const history = [hike(20, 150, "Cerro Manquehue", m)];
    expect(routeComparison(session(130), history)).toMatchObject({ kind: "vs_best", bestMin: 150, deltaMin: -20, assumed: true });
  });

  it("solo cuentan las comparables: una subida corta más rápida no es tu mejor", () => {
    // Hoy: 8 km / 850 m. Antes: 150 min (misma ruta), 140 min (misma), y 60 min por una variante de 4 km.
    const m = { distanceM: 8000, elevationGainM: 850 };
    const history = [
      hike(30, 150, "Cerro Manquehue", m),
      hike(20, 140, "Cerro Manquehue", { distanceM: 7900, elevationGainM: 840 }),
      hike(10, 60, "Cerro Manquehue", { distanceM: 4000, elevationGainM: 850 }),
    ];
    expect(routeComparison(session(130, m), history)).toEqual<RouteFact>({
      kind: "vs_best",
      name: "Cerro Manquehue",
      bestMin: 140,
      deltaMin: -10,
      comparable: 2,
      assumed: false,
    });
  });

  it("ignora en el mismo cálculo otros deportes, otras rutas, inválidos y el mismo día", () => {
    const history = [
      hike(20, 150),
      hike(10, 142),
      log(daysAgo(5), "running", 40, { routeName: "Cerro Manquehue" }),
      hike(4, 90, "Cerro Pochoco"),
      hike(3, 0),
      log(S, "hiking", 100, { routeName: "Cerro Manquehue" }),
    ];
    expect(routeComparison(session(130), history)).toMatchObject({ kind: "vs_best", bestMin: 142, deltaMin: -12, comparable: 2 });
  });
});

describe("routeComparison — no comparable", () => {
  it("si todas las previas son de otra distancia, no compara y dice cuántas hubo", () => {
    const history = [hike(20, 60, "Cerro Manquehue", { distanceM: 4000 }), hike(10, 65, "Cerro Manquehue", { distanceM: 4200 })];
    expect(routeComparison(session(130, { distanceM: 8000 }), history)).toEqual<RouteFact>({
      kind: "not_comparable",
      name: "Cerro Manquehue",
      previous: 2,
    });
  });

  it("si todas las previas son de otro desnivel, tampoco compara", () => {
    const history = [hike(10, 90, "Cerro Manquehue", { elevationGainM: 300 })];
    expect(routeComparison(session(130, { elevationGainM: 850 }), history)).toEqual<RouteFact>({
      kind: "not_comparable",
      name: "Cerro Manquehue",
      previous: 1,
    });
  });

  it("'previous' cuenta solo las previas válidas de la misma ruta y deporte", () => {
    const history = [
      hike(20, 60, "Cerro Manquehue", { distanceM: 4000 }),
      hike(15, 0, "Cerro Manquehue", { distanceM: 4000 }), // inválida
      hike(10, 60, "Cerro Pochoco", { distanceM: 4000 }), // otra ruta
      log(daysAgo(5), "running", 30, { routeName: "Cerro Manquehue", distanceM: 4000 }), // otro deporte
    ];
    expect(routeComparison(session(130, { distanceM: 8000 }), history)).toEqual<RouteFact>({
      kind: "not_comparable",
      name: "Cerro Manquehue",
      previous: 1,
    });
  });
});

describe("espacios Unicode (el core es la fuente de verdad de la clave, ADR 0020)", () => {
  it("NBSP cuenta como espacio al limpiar y al comparar", () => {
    expect(cleanRouteName("Cerro  Manquehue ")).toBe("Cerro Manquehue");
    expect(routeKey("Cerro Manquehue")).toBe(routeKey("cerro manquehue"));
  });
});

describe("routeComparison — una sola comparable entre varias previas", () => {
  it("cuenta solo la comparable aunque la más reciente sea otra ruta", () => {
    const r = routeComparison(session(130, { distanceM: 6000 }), [
      hike(30, 150, "Cerro Manquehue", { distanceM: 6000 }),
      hike(10, 100, "Cerro Manquehue", { distanceM: 9000 }),
    ]);
    expect(r).toMatchObject({ kind: "vs_best", bestMin: 150, comparable: 1 });
  });
});
