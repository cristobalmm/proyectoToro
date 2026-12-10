// Nombre del trekking (ADR 0020): comparar tu tiempo en el mismo cerro, solo entre salidas parecidas. Puro: sin I/O.
import { isValidLog } from "./metrics";
import type { ISODate, SessionLog, SportId } from "./types";

export const MAX_ROUTE_NAME = 60;
/** Diferencia relativa máxima de distancia o desnivel para considerar que es la misma ruta. */
export const ROUTE_TOLERANCE = 0.1;

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Nombre tal como se guarda: sin espacios sobrantes; null si queda vacío o supera 60 caracteres. */
export function cleanRouteName(raw: string): string | null {
  const s = collapse(raw);
  if (s.length === 0 || [...s].length > MAX_ROUTE_NAME) return null;
  return s;
}

/** Clave para reconocer el mismo cerro: sin mayúsculas, tildes ni espacios sobrantes. */
export function routeKey(name: string): string {
  return collapse(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

interface RouteMetrics {
  distanceM?: number;
  elevationGainM?: number;
}

/** ¿Son la misma ruta? Solo se descarta cuando ambos tienen el dato y difieren más de 10%. */
export function comparableRoute(a: RouteMetrics, b: RouteMetrics): { comparable: boolean; assumed: boolean } {
  let assumed = false;
  for (const k of ["distanceM", "elevationGainM"] as const) {
    const x = a[k];
    const y = b[k];
    if (x === undefined || y === undefined) {
      assumed = true;
      continue;
    }
    const max = Math.max(x, y);
    if (max > 0 && Math.abs(x - y) > ROUTE_TOLERANCE * max) return { comparable: false, assumed: false };
  }
  return { comparable: true, assumed };
}

export type RouteFact =
  | { kind: "first_time"; name: string }
  /** Ya fuiste, pero con otra distancia o desnivel: no se comparan tiempos de rutas distintas. */
  | { kind: "not_comparable"; name: string; previous: number }
  /** deltaMin < 0: más rápido que tu mejor vez. assumed: alguna comparación no pudo verificar distancia y desnivel. */
  | { kind: "vs_best"; name: string; bestMin: number; deltaMin: number; comparable: number; assumed: boolean };

export function routeComparison(
  session: { date: ISODate; sportId: SportId; durationMin: number; distanceM?: number; elevationGainM?: number; routeName?: string },
  routeLogs: SessionLog[],
): RouteFact | null {
  if (session.sportId !== "hiking" || session.routeName === undefined) return null;
  const name = cleanRouteName(session.routeName);
  if (name === null || !isValidLog(session)) return null;
  const key = routeKey(name);

  const previous = routeLogs.filter(
    (l) => l.sportId === "hiking" && l.routeName !== undefined && l.date < session.date && isValidLog(l) && routeKey(l.routeName) === key,
  );
  if (previous.length === 0) return { kind: "first_time", name };

  const checks = previous.map((l) => ({ l, c: comparableRoute(session, l) })).filter((x) => x.c.comparable);
  if (checks.length === 0) return { kind: "not_comparable", name, previous: previous.length };

  const bestMin = Math.min(...checks.map((x) => x.l.durationMin));
  return {
    kind: "vs_best",
    name,
    bestMin,
    deltaMin: session.durationMin - bestMin,
    comparable: checks.length,
    assumed: checks.some((x) => x.c.assumed),
  };
}
