import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmsDelete, removeUser } from "./delete-account";

describe("confirmsDelete", () => {
  it("acepta la palabra, sin importar mayúsculas ni espacios alrededor", () => {
    for (const v of ["BORRAR", "borrar", " Borrar "]) expect(confirmsDelete(v), v).toBe(true);
  });
  it("rechaza lo demás", () => {
    for (const v of ["", "BORRA", "borrar todo", "sí", null, undefined, 1]) expect(confirmsDelete(v), String(v)).toBe(false);
  });
});

describe("removeUser", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());
  const admin = (del: string | null, get: string | null) => ({
    deleteUser: vi.fn(async () => ({ error: del ? { code: del } : null })),
    getUserById: vi.fn(async () => ({ error: get ? { code: get } : null })),
  });
  it("borrado normal: no pregunta de nuevo", async () => {
    const a = admin(null, null);
    expect(await removeUser(a, "id-1")).toBe("deleted");
    expect(a.deleteUser).toHaveBeenCalledWith("id-1");
    expect(a.getUserById).not.toHaveBeenCalled();
  });
  it("otra pestaña ya la borró, o se perdió la respuesta después de borrar", async () => {
    expect(await removeUser(admin("user_not_found", null), "x")).toBe("deleted");
    expect(await removeUser(admin("unexpected_failure", "user_not_found"), "x")).toBe("deleted");
  });
  it("falló y la cuenta sigue ahí", async () => {
    expect(await removeUser(admin("unexpected_failure", null), "x")).toBe("kept");
  });
  it("si tampoco se puede preguntar, no afirma nada", async () => {
    expect(await removeUser(admin("unexpected_failure", "unexpected_failure"), "x")).toBe("unknown");
  });
});
