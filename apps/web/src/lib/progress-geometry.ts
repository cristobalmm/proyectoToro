/** Geometría pura de los dibujos de progreso (sin React), para poder probarla. */

/** Acota a 0–1; NaN o infinito = 0. */
export const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : 0);

/**
 * Trazos que se dibujan en orden (líneas de una cancha): cuánto de cada uno (0–100) está dibujado para un avance
 * total `pct` (0–1), repartido según el largo de cada trazo.
 */
export function segmentsProgress(lens: readonly number[], pct: number): number[] {
  const total = lens.reduce((a, b) => a + b, 0);
  let budget = clamp01(pct) * total;
  return lens.map((len) => {
    const drawn = Math.max(0, Math.min(len, budget));
    budget -= len;
    return len > 0 ? (drawn / len) * 100 : 100;
  });
}

export type Point = readonly [number, number];

/** Punto a la fracción `t` (0–1) del largo de una línea quebrada (el caminante sobre el sendero). */
export function pointAlong(points: readonly Point[], t: number): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  const segs = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]));
  let budget = clamp01(t) * segs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < segs.length; i++) {
    const len = segs[i]!;
    if (budget <= len && len > 0) {
      const [x0, y0] = points[i]!;
      const [x1, y1] = points[i + 1]!;
      const f = budget / len;
      return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f };
    }
    budget -= len;
  }
  const last = points[points.length - 1]!;
  return { x: last[0], y: last[1] };
}

/** Discos cargados en cada lado de la barra: solo los completos (honesto: 99% no es la barra llena). */
export function platesLoaded(pct: number, plates: number): number {
  return Math.floor(clamp01(pct) * plates + 1e-9);
}
