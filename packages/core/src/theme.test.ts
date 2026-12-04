import { describe, expect, it } from "vitest";
import { dominantSport } from "./theme";
import type { SessionLog } from "./types";

const log = (date: string, sportId: string, durationMin: number): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
});

const WEEK = "2026-11-30"; // lunes

describe("dominantSport", () => {
  it("devuelve null si no hay registros en la semana", () => {
    expect(dominantSport([], WEEK)).toBeNull();
  });

  it("elige el deporte con más minutos, no con más sesiones", () => {
    const logs = [
      log("2026-11-30", "swimming", 30),
      log("2026-12-01", "swimming", 30),
      log("2026-12-02", "tennis", 90),
    ];
    expect(dominantSport(logs, WEEK)).toBe("tennis");
  });

  it("ignora registros fuera de la semana (antes del lunes y desde el lunes siguiente)", () => {
    const logs = [
      log("2026-11-29", "tennis", 300), // domingo anterior
      log("2026-12-07", "tennis", 300), // lunes siguiente
      log("2026-12-06", "swimming", 40), // domingo de esta semana: cuenta
    ];
    expect(dominantSport(logs, WEEK)).toBe("swimming");
  });

  it("en empate, manda el deporte registrado más recientemente", () => {
    const logs = [
      log("2026-12-03", "tennis", 60),
      log("2026-11-30", "swimming", 60),
    ];
    expect(dominantSport(logs, WEEK)).toBe("tennis");
  });

  it("en empate con la misma fecha, manda el último en la lista", () => {
    const logs = [
      log("2026-12-03", "tennis", 60),
      log("2026-12-03", "swimming", 60),
    ];
    expect(dominantSport(logs, WEEK)).toBe("swimming");
  });
});
