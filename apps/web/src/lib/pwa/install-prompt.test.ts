import { beforeAll, describe, expect, it } from "vitest";

// Una ventana mínima: Node ya trae EventTarget y Event (sin sumar jsdom solo para esto).
beforeAll(() => {
  (globalThis as unknown as { window: EventTarget }).window = new EventTarget();
});

import { captureInstallPrompt, clearInstallPrompt, onInstallPromptChange, savedInstallPrompt } from "./install-prompt";

describe("install-prompt", () => {
  it("guarda el aviso del navegador apenas llega, y avisa qué pasó", () => {
    const seen: string[] = [];
    const off = onInstallPromptChange((c) => seen.push(c));
    captureInstallPrompt();
    captureInstallPrompt(); // una sola vez por carga
    const e = new Event("beforeinstallprompt", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(savedInstallPrompt()).toBe(e);
    clearInstallPrompt();
    expect(savedInstallPrompt()).toBeNull();
    window.dispatchEvent(new Event("appinstalled"));
    expect(seen).toEqual(["available", "cleared", "installed"]);
    off();
  });
});
