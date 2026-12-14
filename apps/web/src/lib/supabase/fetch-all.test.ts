import { describe, expect, it } from "vitest";
import { fetchAll } from "./fetch-all";

/** Servidor falso con `total` filas y un tope por respuesta (`cap`, como el Max rows de PostgREST). */
const server = (total: number, cap: number, opts: { failAt?: number; noCount?: boolean; insertBeforePage2?: boolean; emptyFirst?: boolean } = {}) => {
  const calls: [number, number, boolean][] = [];
  const page = async (from: number, to: number, withCount: boolean) => {
    calls.push([from, to, withCount]);
    if (opts.failAt !== undefined && from >= opts.failAt) return { data: null, error: { message: "boom" } };
    if (opts.emptyFirst && from === 0) return { data: [], error: null, count: total };
    // Una fila nueva al comienzo (orden por fecha desc) antes de la página 2: todo se corre una posición.
    const shift = opts.insertBeforePage2 && from > 0 ? 1 : 0;
    const end = Math.min(to + 1, total + shift, from + cap);
    const data = Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i - shift);
    return { data, error: null, count: withCount && !opts.noCount ? total : null };
  };
  return { page, calls };
};

describe("fetchAll", () => {
  it("lee todo aunque el servidor corte cada respuesta en menos filas que la página", async () => {
    const s = server(2500, 1000);
    const r = await fetchAll(s.page, 5000, { key: String });
    expect(r.rows).toHaveLength(2500);
    expect(r.complete).toBe(true);
    expect(s.calls[0]).toEqual([0, 999, true]);
  });
  it("con un tope del servidor más bajo que la página (500), sigue pidiendo hasta el total", async () => {
    const r = await fetchAll(server(1200, 500).page, 5000, { key: String });
    expect(r.rows).toHaveLength(1200);
    expect(r.complete).toBe(true);
  });
  it("más filas que el máximo: corta y avisa que no está completo", async () => {
    const r = await fetchAll(server(6000, 1000).page, 5000, { key: String });
    expect(r.rows).toHaveLength(5000);
    expect(r.complete).toBe(false);
  });
  it("sin filas: completo y vacío", async () => {
    expect(await fetchAll(server(0, 1000).page, 5000, { key: String })).toEqual({ rows: [], complete: true, error: null });
  });
  it("un error a mitad de camino: no completo y con el error", async () => {
    const r = await fetchAll(server(2500, 1000, { failAt: 1000 }).page, 5000, { key: String });
    expect(r.complete).toBe(false);
    expect(r.error).toEqual({ message: "boom" });
  });
  it("si el servidor no da el total, nunca se da por completo", async () => {
    const r = await fetchAll(server(300, 1000, { noCount: true }).page, 5000, { key: String });
    expect(r.rows).toHaveLength(300);
    expect(r.complete).toBe(false);
  });
});

describe("fetchAll — escrituras entre páginas y cortes", () => {
  it("si entra una fila entre la página 1 y la 2, no se cuenta dos veces y no se da por completo", async () => {
    const r = await fetchAll(server(1500, 1000, { insertBeforePage2: true }).page, 5000, { key: String });
    expect(new Set(r.rows).size).toBe(r.rows.length);
    expect(r.complete).toBe(false);
  });
  it("la última página se acota al máximo aunque no sea múltiplo de la página", async () => {
    const s = server(6000, 1000);
    const r = await fetchAll(s.page, 2500, { key: String });
    expect(r.rows).toHaveLength(2500);
    expect(s.calls.at(-1)).toEqual([2000, 2499, false]);
  });
  it("primera página vacía con total > 0: no completo", async () => {
    const r = await fetchAll(server(10, 1000, { emptyFirst: true }).page, 5000, { key: String });
    expect(r.complete).toBe(false);
  });
  it("error en la primera página", async () => {
    const r = await fetchAll(server(10, 1000, { failAt: 0 }).page, 5000, { key: String });
    expect(r).toEqual({ rows: [], complete: false, error: { message: "boom" } });
  });
  it("stopIfOver: si el total supera el máximo, corta tras la primera página", async () => {
    const s = server(6000, 1000);
    const r = await fetchAll(s.page, 5000, { key: String, stopIfOver: true });
    expect(r).toEqual({ rows: [], complete: false, error: null });
    expect(s.calls).toHaveLength(1);
  });
});
