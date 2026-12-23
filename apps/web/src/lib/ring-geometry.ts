/** Geometría del aro de la semana (sin React), para poder probarla. Grados desde arriba, en el sentido del reloj. */

/** El hocico tapa esta parte de arriba: los tramos se reparten en el resto, así todos se ven iguales. */
export const RING_START = 16;
const GAP = 7;

export type RingSegment = { start: number; sweep: number; filled: boolean };

/** Un tramo por día de la meta. Los días extra no agregan tramos: el aro ya está cerrado. */
export function ringSegments(days: number, target: number): RingSegment[] {
  if (!Number.isInteger(target) || target < 1 || target > 7) return [];
  const span = (360 - 2 * RING_START - GAP * (target - 1)) / target;
  return Array.from({ length: target }, (_, i) => ({ start: RING_START + i * (span + GAP), sweep: span, filled: i < days }));
}
