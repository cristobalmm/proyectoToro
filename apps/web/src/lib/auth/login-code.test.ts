import { describe, expect, it } from "vitest";
import { isSendRateLimited, isUnknownAccount, normalizeCode, normalizeEmail, sendCodeError, verifyCodeError } from "./login-code";

describe("normalizeEmail", () => {
  it("limpia espacios y mayúsculas", () => {
    expect(normalizeEmail("  Cristobal@Gmail.COM ")).toBe("cristobal@gmail.com");
  });
  it("rechaza lo que no es un correo", () => {
    for (const v of ["", "sin-arroba", "a@b", "a b@c.cl", null, 3]) expect(normalizeEmail(v), String(v)).toBeNull();
    expect(normalizeEmail(`${"a".repeat(250)}@b.cl`)).toBeNull();
  });
});

describe("normalizeCode", () => {
  it("acepta 6 a 10 dígitos, con espacios o guion", () => {
    expect(normalizeCode("123456")).toBe("123456");
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(normalizeCode("123-456")).toBe("123456");
    expect(normalizeCode("12345678")).toBe("12345678");
  });
  it("rechaza lo demás", () => {
    for (const v of ["12345", "12345678901", "12a456", "", undefined]) expect(normalizeCode(v), String(v)).toBeNull();
  });
});

describe("errores", () => {
  it("límite de envío (se trata como enviado, para no revelar la cuenta)", () => {
    expect(isSendRateLimited("over_email_send_rate_limit")).toBe(true);
    expect(isSendRateLimited("over_request_rate_limit")).toBe(true);
    expect(isSendRateLimited("otp_disabled")).toBe(false);
    expect(sendCodeError()).toMatch(/No se pudo enviar/);
  });
  it("verificación: código malo vs. otro error", () => {
    expect(verifyCodeError("otp_expired")).toMatch(/no es correcto o ya venció/);
    expect(verifyCodeError("invalid_credentials")).toMatch(/no es correcto/);
    expect(verifyCodeError("over_request_rate_limit")).toMatch(/Demasiados intentos/);
    expect(verifyCodeError("unexpected_failure")).toMatch(/No se pudo verificar/);
  });
  it("cuenta inexistente no se revela", () => {
    for (const c of ["otp_disabled", "signup_disabled", "user_not_found"]) expect(isUnknownAccount(c), c).toBe(true);
    expect(isUnknownAccount("over_email_send_rate_limit")).toBe(false);
  });
});
