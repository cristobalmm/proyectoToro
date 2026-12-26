import { describe, expect, it } from "vitest";
import { routineOf } from "./routine";

describe("routineOf", () => {
  it("ordena por día y descarta franjas desconocidas", () => {
    const data = [{ weekday: 4, sport_id: "gym", part: "evening" }, { weekday: 0, sport_id: "swimming", part: "morning" }, { weekday: 1, sport_id: "gym", part: "noon" }];
    expect(routineOf({ data, error: null })).toEqual([{ weekday: 0, sportId: "swimming", part: "morning" }, { weekday: 4, sportId: "gym", part: "evening" }]);
  });
  it("distingue no tener la tabla, no tener plan y no poder leer", () => {
    expect(routineOf({ data: null, error: { code: "PGRST205" } })).toBeNull();
    expect(routineOf({ data: [], error: null })).toEqual([]);
    expect(routineOf({ data: null, error: { code: "57014" } })).toBe("error");
  });
});
