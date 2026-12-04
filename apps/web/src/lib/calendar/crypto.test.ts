import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hasCalendarKey, titleHash } from "./crypto";

const URL_ICS = "https://p42-caldav.icloud.com/published/2/abc123";
const USER = "11111111-1111-1111-1111-111111111111";

describe("cifrado de links", () => {
  beforeEach(() => {
    process.env.CALENDAR_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  });
  afterEach(() => {
    delete process.env.CALENDAR_ENCRYPTION_KEY;
  });

  it("ida y vuelta, y el texto cifrado no contiene el link", () => {
    const enc = encryptSecret(URL_ICS, USER);
    expect(enc).not.toContain("icloud");
    expect(decryptSecret(enc, USER)).toBe(URL_ICS);
  });

  it("dos cifrados del mismo link son distintos (IV aleatorio)", () => {
    expect(encryptSecret(URL_ICS, USER)).not.toBe(encryptSecret(URL_ICS, USER));
  });

  it("detecta alteraciones", () => {
    const parts = encryptSecret(URL_ICS, USER).split(".");
    const ct = Buffer.from(parts[3]!, "base64url");
    ct[0] = ct[0]! ^ 1;
    parts[3] = ct.toString("base64url");
    expect(() => decryptSecret(parts.join("."), USER)).toThrow();
  });

  it("con otra clave no se puede descifrar", () => {
    const enc = encryptSecret(URL_ICS, USER);
    process.env.CALENDAR_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    expect(() => decryptSecret(enc, USER)).toThrow();
  });

  it("copiado a otro usuario no descifra (AAD)", () => {
    expect(() => decryptSecret(encryptSecret(URL_ICS, USER), "22222222-2222-2222-2222-222222222222")).toThrow();
  });

  it("rechaza un tag truncado", () => {
    const parts = encryptSecret(URL_ICS, USER).split(".");
    parts[2] = Buffer.from(parts[2]!, "base64url").subarray(0, 4).toString("base64url");
    expect(() => decryptSecret(parts.join("."), USER)).toThrow("ics_bad_secret");
  });

  it("titleHash: estable, distinto por título y no es un SHA-256 simple", () => {
    expect(titleHash("examen")).toBe(titleHash("examen"));
    expect(titleHash("examen")).not.toBe(titleHash("pega"));
    expect(titleHash("examen")).not.toBe("4c1a2a1b0ff4e5b9b0e1f8bbd4e3b6dbf8c0e9e1e7bdb8c0d0a2b9c4c8b8e5f0");
  });

  it("sin clave o con clave corta: hasCalendarKey false y encrypt lanza", () => {
    process.env.CALENDAR_ENCRYPTION_KEY = randomBytes(16).toString("base64");
    expect(hasCalendarKey()).toBe(false);
    delete process.env.CALENDAR_ENCRYPTION_KEY;
    expect(() => encryptSecret(URL_ICS, USER)).toThrow(/CALENDAR_ENCRYPTION_KEY/);
  });
});
