import { describe, expect, it } from "vitest";
import { notificationsView } from "./view";

const base = { hasKey: true, ios: false, standalone: false, supported: true, permission: "default" as const, subscribed: false, mine: false };

describe("notificationsView", () => {
  it("sin llaves en el servidor: no configurado (antes que todo)", () => {
    expect(notificationsView({ ...base, hasKey: false, subscribed: true })).toBe("not_configured");
  });
  it("iPhone sin instalar: primero instalar", () => {
    expect(notificationsView({ ...base, ios: true })).toBe("install_first");
    expect(notificationsView({ ...base, ios: true, standalone: true })).toBe("off");
  });
  it("sin soporte, bloqueados, activados o por activar", () => {
    expect(notificationsView({ ...base, supported: false })).toBe("unsupported");
    expect(notificationsView({ ...base, permission: "denied" })).toBe("denied");
    expect(notificationsView({ ...base, permission: "granted", subscribed: true, mine: true })).toBe("on");
    // Suscrito en este navegador pero a nombre de otra cuenta (teléfono compartido): se ofrece activar.
    expect(notificationsView({ ...base, permission: "granted", subscribed: true, mine: false })).toBe("off");
    // Con permiso pero sin suscripción (o al revés), se ofrece activar de nuevo.
    expect(notificationsView({ ...base, permission: "granted", subscribed: false })).toBe("off");
    expect(notificationsView({ ...base, permission: "default", subscribed: true, mine: true })).toBe("off");
  });
});
