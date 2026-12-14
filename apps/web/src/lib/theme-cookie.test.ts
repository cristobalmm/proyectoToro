import { describe, expect, it } from "vitest";
import { themeFromCookie } from "./theme-cookie";

describe("themeFromCookie", () => {
  it("un tema conocido se usa; cualquier otra cosa, natación", () => {
    expect(themeFromCookie("tennis")).toBe("tennis");
    expect(themeFromCookie("gym")).toBe("gym");
    expect(themeFromCookie(undefined)).toBe("swimming");
    expect(themeFromCookie("<script>")).toBe("swimming");
    expect(themeFromCookie("")).toBe("swimming");
    expect(themeFromCookie("Tennis")).toBe("swimming");
  });
});
