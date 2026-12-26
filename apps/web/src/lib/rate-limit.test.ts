import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowAttempt, RATE_LIMITS, rateKeyHash } from "./rate-limit";

const EMAIL = "persona@example.com";

beforeEach(() => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "llave-de-prueba");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("rateKeyHash", () => {
  it("no deja ver el correo y cambia según el límite, la persona y la llave", () => {
    const h = rateKeyHash("login_send", EMAIL, "a");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(rateKeyHash("login_send", EMAIL, "a")).toBe(h);
    expect(rateKeyHash("login_verify", EMAIL, "a")).not.toBe(h);
    expect(rateKeyHash("login_send", "otra@example.com", "a")).not.toBe(h);
    expect(rateKeyHash("login_send", EMAIL, "b")).not.toBe(h);
  });
});

describe("allowAttempt", () => {
  it("manda el límite que corresponde y nunca el correo", async () => {
    const take = vi.fn(async () => ({ data: true, error: null }));
    expect(await allowAttempt("login_verify", EMAIL, take)).toBe(true);
    expect(take).toHaveBeenCalledWith({
      p_bucket: "login_verify",
      p_key_hash: rateKeyHash("login_verify", EMAIL, "llave-de-prueba"),
      p_max: RATE_LIMITS.login_verify.max,
      p_window_seconds: RATE_LIMITS.login_verify.windowSeconds,
    });
    expect(JSON.stringify(take.mock.calls)).not.toContain(EMAIL);
  });
  it("rechaza cuando la base dice que ya llegó al máximo", async () => {
    expect(await allowAttempt("login_send", EMAIL, async () => ({ data: false, error: null }))).toBe(false);
  });
  it("si falta la migración o la base falla, permite y lo deja en el log sin el correo", async () => {
    const log = vi.mocked(console.error);
    expect(await allowAttempt("login_send", EMAIL, async () => ({ data: null, error: { code: "PGRST202", message: EMAIL } }))).toBe(true);
    expect(await allowAttempt("login_send", EMAIL, async () => Promise.reject(new Error(EMAIL)))).toBe(true);
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain(EMAIL);
  });
  it("sin la secret key no cuenta", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const take = vi.fn();
    expect(await allowAttempt("login_send", EMAIL, take)).toBe(true);
    expect(take).not.toHaveBeenCalled();
  });
});
