import { MET_TABLE } from "@coach/core";
import { describe, expect, it } from "vitest";
import { SPORT_THEMES, themeFor, themeInfo } from "./sport-theme";

describe("themeFor", () => {
  it("cada deporte con energía en el core tiene su tema (un deporte nuevo sin tema hace fallar este test)", () => {
    for (const s of Object.keys(MET_TABLE)) expect(themeFor(s)).toBe(s);
    expect([...SPORT_THEMES].sort()).toEqual(Object.keys(MET_TABLE).sort());
  });
  it("sin deporte o uno desconocido usa natación", () => {
    expect(themeFor(null)).toBe("swimming");
    expect(themeFor("curling")).toBe("swimming");
  });
});

describe("themeInfo", () => {
  it("cada tema tiene titular, frase de su dibujo y color sobre el dibujo", () => {
    for (const t of SPORT_THEMES) {
      const i = themeInfo(t);
      expect(i.title).toMatch(/^Semana de /);
      expect(i.fills.length).toBeGreaterThan(5);
      expect(i.onDrawing).toMatch(/^text-/);
    }
  });
});
