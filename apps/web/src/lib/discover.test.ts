import { describe, expect, it } from "vitest";
import { nextTip, parseDismissed } from "./discover";

const base = { mobile: true, install: "ios", notifications: "install_first", hasCalendar: false, hasLogs: false, dismissed: [] } as const;

describe("nextTip", () => {
  it("presenta de a una: instalar, avisos, calendario y coach", () => {
    expect(nextTip(base)).toBe("install");
    expect(nextTip({ ...base, install: "installed", notifications: "off" })).toBe("notifications");
    expect(nextTip({ ...base, install: "installed", notifications: "on", hasLogs: true })).toBe("calendar");
    expect(nextTip({ ...base, install: "installed", notifications: "on", hasLogs: true, hasCalendar: true })).toBe("coach");
  });
  it("calendario y coach esperan al primer registro", () => {
    expect(nextTip({ ...base, dismissed: ["install"] })).toBeNull();
  });
  it("no insiste con lo descartado, ni con instalar en un computador, ni con el calendario si no se sabe", () => {
    expect(nextTip({ ...base, hasLogs: true, dismissed: ["install", "calendar"] })).toBe("coach");
    expect(nextTip({ ...base, mobile: false })).toBeNull();
    expect(nextTip({ ...base, mobile: false, hasLogs: true, hasCalendar: null, dismissed: ["coach"] })).toBeNull();
  });
});

describe("parseDismissed", () => {
  it("tolera basura", () => {
    expect(parseDismissed('["install","x"]')).toEqual(["install"]);
    for (const raw of [null, "{", "3", "null"]) expect(parseDismissed(raw)).toEqual([]);
  });
});
