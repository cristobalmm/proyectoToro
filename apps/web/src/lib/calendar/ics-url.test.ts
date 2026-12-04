import { describe, expect, it } from "vitest";
import { isAllowedIcsHost, normalizeIcsUrl } from "./ics-url";

describe("normalizeIcsUrl", () => {
  it("acepta webcal de iCloud y lo pasa a https", () => {
    expect(normalizeIcsUrl("  webcal://p42-caldav.icloud.com/published/2/MTIz ")).toEqual({
      ok: true,
      url: "https://p42-caldav.icloud.com/published/2/MTIz",
      provider: "iCloud",
    });
  });

  it("acepta el .ics publicado de Outlook", () => {
    const r = normalizeIcsUrl("https://outlook.office365.com/owa/calendar/abc@uc.cl/xyz/calendar.ics");
    expect(r).toMatchObject({ ok: true, provider: "Outlook" });
  });

  it.each([
    ["http://p42-caldav.icloud.com/published/2/x", "http"],
    ["https://evil.com/p42-caldav.icloud.com", "otro host"],
    ["https://p42-caldav.icloud.com.evil.com/x", "sufijo falso"],
    ["https://127.0.0.1/x", "IP interna"],
    ["https://user:pass@outlook.office365.com/x", "con credenciales"],
    ["https://outlook.office365.com:8443/x", "con puerto"],
    ["no es un link", "texto"],
    ["file:///etc/passwd", "archivo"],
  ])("rechaza %s (%s)", (raw) => {
    expect(normalizeIcsUrl(raw).ok).toBe(false);
  });

  it("isAllowedIcsHost revisa cada redirección", () => {
    expect(isAllowedIcsHost("https://p12-caldav.icloud.com/published/2/x")).toBe(true);
    expect(isAllowedIcsHost("https://169.254.169.254/latest")).toBe(false);
    expect(isAllowedIcsHost("http://outlook.office365.com/x")).toBe(false);
    expect(isAllowedIcsHost("https://outlook.office365.com:8443/x")).toBe(false);
    expect(isAllowedIcsHost("https://a:b@outlook.office365.com/x")).toBe(false);
  });
});
