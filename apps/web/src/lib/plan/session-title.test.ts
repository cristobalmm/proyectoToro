import { describe, expect, it } from "vitest";
import { sessionTitleOf } from "./session-title";

const football = { sportId: "football", sportName: "Fútbol", durationMin: 90, alt: { sportId: "running", sportName: "Trote", durationMin: 40 } };

describe("sessionTitleOf", () => {
  it("pendiente con plan B: el título es el fútbol y el plan B va en su línea", () => {
    expect(sessionTitleOf({ ...football, status: "pending" })).toEqual({ title: "Fútbol, 90 min", doneSportId: "football", planBLine: "Plan B: trote, 40 min" });
  });
  it("hecha con el plan B: dice lo que hiciste", () => {
    expect(sessionTitleOf({ ...football, status: "done", logged: { sportId: "running", durationMin: 45 } })).toEqual({
      title: "Trote, 45 min",
      doneSportId: "running",
      planBLine: "Hiciste el plan B: cuenta igual.",
    });
  });
  it("hecha jugando fútbol, o sin plan B: como siempre", () => {
    expect(sessionTitleOf({ ...football, status: "done", logged: { sportId: "football", durationMin: 80 } }).title).toBe("Fútbol, 90 min");
    expect(sessionTitleOf({ sportId: "tennis", sportName: "Tenis", durationMin: 60, status: "pending" })).toEqual({ title: "Tenis, 60 min", doneSportId: "tennis", planBLine: null });
  });
});
