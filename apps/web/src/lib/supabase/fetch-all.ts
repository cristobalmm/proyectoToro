// Lee una consulta completa por páginas (hasta `max` filas). PostgREST corta cada respuesta en su "Max rows"
// (1.000 por defecto en Supabase), así que un `.limit(5000)` puede volver con 1.000 filas sin avisar. Aquí se pide el
// total exacto en la primera página y el resultado solo se da por completo si se leyeron exactamente esas filas, sin
// repetidas (si alguien escribe entre una página y otra, el corrimiento puede repetir o saltar filas).

export type FetchPage<T> = { data: T[] | null; error: { message: string; code?: string } | null; count?: number | null };

export type FetchAll<T> = { rows: T[]; complete: boolean; error: FetchPage<T>["error"] };

export async function fetchAll<T>(
  /** Arma la consulta con orden estable (con desempate) y `.range(from, to)`; con `withCount`, `{ count: "exact" }`. */
  page: (from: number, to: number, withCount: boolean) => PromiseLike<FetchPage<T>>,
  max: number,
  opts: {
    /** Identidad de cada fila, para no contar dos veces una fila que se corrió de página. */
    key: (row: T) => string;
    pageSize?: number;
    /** Si el total ya supera el máximo, no seguir leyendo (para quien no usa un resultado parcial). */
    stopIfOver?: boolean;
  },
): Promise<FetchAll<T>> {
  const pageSize = opts.pageSize ?? 1000;
  const rows: T[] = [];
  const seen = new Set<string>();
  let total: number | null = null;
  let offset = 0;
  while (rows.length < max) {
    const first = offset === 0;
    const res = await page(offset, Math.min(offset + pageSize, max) - 1, first);
    if (res.error) return { rows, complete: false, error: res.error };
    if (first) {
      total = typeof res.count === "number" ? res.count : null;
      if (opts.stopIfOver && total !== null && total > max) return { rows: [], complete: false, error: null };
    }
    const data = res.data ?? [];
    offset += data.length;
    for (const r of data) {
      const k = opts.key(r);
      if (seen.has(k)) continue;
      seen.add(k);
      rows.push(r);
    }
    if (total !== null && offset >= total) break;
    // Sin filas nuevas (o sin total conocido y página corta): no hay más que leer.
    if (data.length === 0 || (total === null && data.length < pageSize)) break;
  }
  // Completo solo si sabemos el total, cabe en el máximo y leímos exactamente esa cantidad de filas distintas.
  const complete = total !== null && total <= max && rows.length === total && offset === total;
  return { rows: rows.slice(0, max), complete, error: null };
}
