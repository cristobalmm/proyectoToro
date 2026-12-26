import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MAX_NEWS, NEWS, unseenNews, type NewsItem } from "./news";

const item = (id: string, date: string): NewsItem => ({ id, date, title: id, text: "", where: "", href: "/" });
const news = [item("d", "2027-01-05"), item("c", "2027-01-05"), item("b", "2027-01-02"), item("a", "2026-12-26")];
const ids = (x: NewsItem[]) => x.map((n) => n.id);

describe("unseenNews", () => {
  it("muestra solo lo publicado después de lo último que viste", () => {
    expect(ids(unseenNews(news, "b", "2026-10-01"))).toEqual(["d", "c"]);
    expect(unseenNews(news, "d", "2026-10-01")).toEqual([]);
  });
  it("separa dos actualizaciones del mismo día", () => {
    expect(ids(unseenNews(news, "c", "2026-10-01"))).toEqual(["d"]);
  });
  it("sin nada guardado, parte desde el día en que armaste tu semana", () => {
    expect(ids(unseenNews(news, null, "2027-01-02"))).toEqual(["d", "c"]);
    expect(unseenNews(news, null, "2027-01-05")).toEqual([]);
    expect(unseenNews(news, null, null)).toEqual([]);
  });
  it("si lo guardado ya no existe, usa la fecha", () => {
    expect(ids(unseenNews(news, "borrada", "2027-01-02"))).toEqual(["d", "c"]);
  });
  it("no muestra más de las que se leen, y son las más nuevas", () => {
    expect(ids(unseenNews(news, null, "2026-10-01"))).toEqual(["d", "c", "b"].slice(0, MAX_NEWS));
  });
});

describe("NEWS", () => {
  it("tiene ids únicos y va de la más nueva a la más antigua", () => {
    expect(new Set(NEWS.map((n) => n.id)).size).toBe(NEWS.length);
    const dates = NEWS.map((n) => n.date);
    expect(dates).toEqual([...dates].sort().reverse());
    for (const d of dates) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("cada una lleva a una pantalla que existe", () => {
    for (const n of NEWS) {
      const path = n.href.split(/[?#]/)[0]!.replace(/\/$/, "");
      expect(existsSync(fileURLToPath(new URL(`../app${path}/page.tsx`, import.meta.url))), n.href).toBe(true);
    }
  });
  it("si baja a una sección de Ajustes, la sección existe", () => {
    const form = readFileSync(fileURLToPath(new URL("../app/configuracion/SetupForm.tsx", import.meta.url)), "utf8");
    for (const n of NEWS.filter((x) => x.href.startsWith("/configuracion#"))) expect(form).toContain(`id="${n.href.split("#")[1]}"`);
  });
});
