import { describe, expect, it } from "vitest";
import { snoozeCookieValue, snoozedUntilFor } from "./snooze";

describe("cookie de 'Ahora no'", () => {
  it("devuelve la fecha si es del mismo usuario", () => {
    expect(snoozedUntilFor(snoozeCookieValue("u1", "2026-12-14"), "u1")).toBe("2026-12-14");
  });
  it("se ignora si es de otro usuario", () => {
    expect(snoozedUntilFor(snoozeCookieValue("u1", "2026-12-14"), "u2")).toBeNull();
  });
  it("se ignora si está vacía, sin usuario o con fecha inválida", () => {
    expect(snoozedUntilFor(undefined, "u1")).toBeNull();
    expect(snoozedUntilFor("2026-12-14", "u1")).toBeNull();
    expect(snoozedUntilFor("u1:2026-02-30", "u1")).toBeNull();
  });
});
