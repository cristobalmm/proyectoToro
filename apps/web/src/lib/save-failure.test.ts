import { describe, expect, it } from "vitest";
import { redirect } from "next/navigation";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { orSaveFailure, SAVE_FAILURE_TEXT, saveFailure } from "./save-failure";

const thrown = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error("no lanzó");
};

describe("saveFailure", () => {
  it("una redirección (p. ej. sesión vencida → login) se deja pasar, nunca se muestra como error", () => {
    const e = thrown(() => redirect("/login"));
    expect(() => saveFailure(e, true)).toThrow();
  });

  it("una versión nueva de la app pide recargar", () => {
    expect(saveFailure(new UnrecognizedActionError("Server Action not found"), true)).toEqual({
      reason: "new_version",
      message: SAVE_FAILURE_TEXT.new_version,
    });
  });

  it("sin conexión lo dice", () => {
    expect(saveFailure(new TypeError("Failed to fetch"), false)).toEqual({ reason: "offline", message: SAVE_FAILURE_TEXT.offline });
  });

  it("otro error: mensaje genérico y honesto", () => {
    expect(saveFailure(new Error("boom"), true)).toEqual({ reason: "unknown", message: SAVE_FAILURE_TEXT.unknown });
  });
});

describe("orSaveFailure", () => {
  const wrap = (action: () => Promise<{ error?: string; ok?: boolean }>) => orSaveFailure(action, (error) => ({ error }));
  it("si la acción responde, devuelve su respuesta", async () => {
    expect(await wrap(async () => ({ ok: true }))({}, new FormData())).toEqual({ ok: true });
  });
  it("si no llega a responder, el aviso queda en el formulario", async () => {
    const r = await wrap(async () => Promise.reject(new TypeError("Failed to fetch")))({}, new FormData());
    expect(Object.values(SAVE_FAILURE_TEXT)).toContain(r.error);
  });
  it("una redirección se deja pasar", async () => {
    await expect(wrap(async () => redirect("/login"))({}, new FormData())).rejects.toThrow();
  });
});
