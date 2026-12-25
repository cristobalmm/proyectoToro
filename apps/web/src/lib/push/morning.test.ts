import { describe, expect, it } from "vitest";
import { morningMessage, type MorningSession } from "./morning";

const swim: MorningSession = { sportName: "Natación", durationMin: 45, intensity: "easy" };
const tennis: MorningSession = { sportName: "Tenis", durationMin: 60, intensity: "hard" };
const day = (pending: MorningSession[], resolvedToday = false) => ({ pending, resolvedToday });

describe("morningMessage", () => {
  it("día normal: la sesión de hoy", () => {
    expect(morningMessage("same", day([swim]))).toEqual({
      title: "Hoy: Natación, 45 min",
      body: "Intensidad suave. Cuando termines, regístrala en la app.",
      url: "/",
      tag: "morning",
    });
  });
  it("dos sesiones el mismo día (plural)", () => {
    const m = morningMessage("same", day([swim, tennis]));
    expect(m?.title).toBe("Hoy: Natación, 45 min + Tenis, 60 min");
    expect(m?.body).toBe("Intensidad suave y exigente. Cuando termines, regístralas en la app.");
  });
  it("descanso, o lo de hoy ya hecho, sin cambios: no hay aviso", () => {
    expect(morningMessage("same", day([]))).toBeNull();
    expect(morningMessage("same", day([], true))).toBeNull();
  });
  it("el plan cambió: lo dice, con o sin sesión hoy", () => {
    expect(morningMessage("changed", day([swim]))).toMatchObject({
      title: "Tu plan cambió",
      body: "Hoy: Natación, 45 min (suave). Revisa en la app qué se movió y por qué.",
    });
    expect(morningMessage("changed", day([]))?.body).toBe("Hoy toca descanso. Revisa en la app qué se movió y por qué.");
  });
  it("no dice 'descanso' si ya registraste lo de hoy", () => {
    expect(morningMessage("changed", day([], true))?.body).toBe("Lo de hoy ya está registrado. Revisa en la app qué se movió y por qué.");
  });
  it("semana nueva", () => {
    expect(morningMessage("new_week", day([tennis]))).toMatchObject({
      title: "Tu semana está lista",
      body: "Hoy: Tenis, 60 min (exigente). Mira la semana completa en la app.",
    });
  });
  it("ayer quedó algo sin marcar: lo pregunta, sin decir que faltaste", () => {
    const d = { ...day([swim]), unmarkedYesterday: ["Tenis"] };
    expect(morningMessage("same", d)?.body).toBe("Intensidad suave. Cuando termines, regístrala en la app. ¿Hiciste tenis ayer? Márcalo en la app.");
    expect(morningMessage("new_week", d)?.body).toContain("¿Hiciste tenis ayer?");
    // No agrega avisos: en un día de descanso sin cambios no se manda nada.
    expect(morningMessage("same", { ...day([]), unmarkedYesterday: ["Tenis"] })).toBeNull();
  });
});
