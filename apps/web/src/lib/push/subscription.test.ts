import { describe, expect, it } from "vitest";
import { isPushServiceUrl, parseSubscription, sameKey, vapidKeyToBytes } from "./subscription";

const p256dh = "B" + "A".repeat(86);
const auth = "abcdefghijklmnopqrstuv";

describe("isPushServiceUrl", () => {
  it("acepta los servicios de push conocidos", () => {
    for (const u of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QOabc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) {
      expect(isPushServiceUrl(u), u).toBe(true);
    }
  });
  it("rechaza cualquier otra dirección (el servidor no debe llamar a sitios arbitrarios)", () => {
    for (const u of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.com/x",
      "https://evilfcm.googleapis.com/x",
      "https://notify.windows.com/x",
      "https://localhost/x",
      "https://169.254.169.254/latest",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "no es una url",
    ]) {
      expect(isPushServiceUrl(u), u).toBe(false);
    }
  });
});

describe("parseSubscription", () => {
  it("toma endpoint y llaves de PushSubscription.toJSON()", () => {
    expect(parseSubscription({ endpoint: "https://web.push.apple.com/QO1", expirationTime: null, keys: { p256dh, auth } })).toEqual({
      endpoint: "https://web.push.apple.com/QO1",
      p256dh,
      auth,
    });
  });
  it("rechaza datos raros", () => {
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription({ endpoint: "https://evil.com/x", keys: { p256dh, auth } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://web.push.apple.com/" + "a".repeat(1100), keys: { p256dh, auth } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://web.push.apple.com/x", keys: { p256dh: "corta", auth } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://web.push.apple.com/x", keys: { p256dh, auth: "no/valida+" } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://web.push.apple.com/x" })).toBeNull();
  });
});

describe("vapidKeyToBytes", () => {
  it("base64url → bytes", () => {
    expect(Array.from(vapidKeyToBytes("AQID_-8"))).toEqual([1, 2, 3, 255, 239]);
  });
});

describe("sameKey", () => {
  it("compara byte a byte", () => {
    const k = new Uint8Array([1, 2, 3]);
    expect(sameKey(new Uint8Array([1, 2, 3]).buffer, k)).toBe(true);
    expect(sameKey(new Uint8Array([1, 2, 4]).buffer, k)).toBe(false);
    expect(sameKey(new Uint8Array([1, 2]).buffer, k)).toBe(false);
    expect(sameKey(null, k)).toBe(false);
  });
});
