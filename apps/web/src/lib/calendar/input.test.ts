import { describe, expect, it } from "vitest";
import { icsErrorMessage, parseCalendarInput } from "./input";

const ok = { label: "  Examen  ", kind: "exam", url: "webcal://p42-caldav.icloud.com/published/2/abc" };

describe("parseCalendarInput", () => {
  it("limpia el nombre y normaliza el link", () => {
    expect(parseCalendarInput(ok)).toEqual({
      ok: true,
      value: { label: "Examen", kind: "exam", url: "https://p42-caldav.icloud.com/published/2/abc", provider: "iCloud" },
    });
  });

  it("reporta todos los errores a la vez, por campo", () => {
    const r = parseCalendarInput({ label: " ", kind: "high_load", url: "https://evil.com/x.ics" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.field)).toEqual(["label", "kind", "url"]);
  });

  it("rechaza nombres largos y valores que no son texto", () => {
    expect(parseCalendarInput({ ...ok, label: "x".repeat(41) }).ok).toBe(false);
    expect(parseCalendarInput({ label: 3, kind: null, url: undefined }).ok).toBe(false);
  });
});

describe("icsErrorMessage", () => {
  it("explica en español y nunca expone el código", () => {
    for (const code of ["ics_http_404", "ics_http_500", "ics_timeout", "ics_parse_error", "ics_too_complex", "ics_error", "x"]) {
      const msg = icsErrorMessage(code);
      expect(msg.length).toBeGreaterThan(10);
      expect(msg).not.toContain("ics_");
    }
    expect(icsErrorMessage(null)).toBe("");
  });
});

describe("parseCalendarInput — bordes", () => {
  it("colapsa espacios internos y acepta exactamente 40 caracteres", () => {
    const r = parseCalendarInput({ ...ok, label: "Mis   pruebas  UC" });
    expect(r.ok && r.value.label).toBe("Mis pruebas UC");
    expect(parseCalendarInput({ ...ok, label: "x".repeat(40) }).ok).toBe(true);
  });

  it("explica un secreto ilegible", () => {
    expect(icsErrorMessage("ics_bad_secret")).toContain("vuelve a agregarlo");
  });
});
