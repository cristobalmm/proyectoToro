import { describe, expect, it } from "vitest";
import { installView, isIOS } from "./install";

describe("isIOS", () => {
  it("iPhone, iPad clásico y iPad que se presenta como Mac", () => {
    expect(isIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)", "iPhone", 5)).toBe(true);
    expect(isIOS("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", "iPad", 5)).toBe(true);
    expect(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe(true);
  });
  it("Mac de escritorio y Android: no", () => {
    expect(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0)).toBe(false);
    expect(isIOS("Mozilla/5.0 (Linux; Android 15; Pixel 9)", "Linux armv8l", 5)).toBe(false);
  });
});

describe("installView", () => {
  it("instalada gana siempre", () => {
    expect(installView({ standalone: true, ios: true, canPrompt: true })).toBe("installed");
  });
  it("iPhone sin instalar: pasos de Compartir (aunque el navegador ofreciera botón)", () => {
    expect(installView({ standalone: false, ios: true, canPrompt: true })).toBe("ios");
  });
  it("con botón del navegador, o si no, el menú", () => {
    expect(installView({ standalone: false, ios: false, canPrompt: true })).toBe("prompt");
    expect(installView({ standalone: false, ios: false, canPrompt: false })).toBe("manual");
  });
});
