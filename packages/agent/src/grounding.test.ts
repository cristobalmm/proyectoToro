import { describe, expect, it } from "vitest";
import { saidDistanceM, saidMinutes } from "./grounding";

describe("saidMinutes: ¿la persona dijo esos minutos?", () => {
  it("cifras con o sin unidad", () => {
    expect(saidMinutes(["Hoy nadé 40 minutos, 1.500 metros."], 40)).toBe(true);
    expect(saidMinutes(["troté 5 km en 30 min"], 30)).toBe(true);
    expect(saidMinutes(["jugué 45"], 45)).toBe(true);
    expect(saidMinutes(["jugué 45."], 45)).toBe(true);
    expect(saidMinutes(["fueron 50. Intenso"], 50)).toBe(true);
  });
  it("horas y fracciones", () => {
    expect(saidMinutes(["jugué una hora"], 60)).toBe(true);
    expect(saidMinutes(["1 hora y media de tenis"], 90)).toBe(true);
    expect(saidMinutes(["hora y media"], 90)).toBe(true);
    expect(saidMinutes(["media hora de trote"], 30)).toBe(true);
    expect(saidMinutes(["1h20 en el cerro"], 80)).toBe(true);
    expect(saidMinutes(["1:45 de trekking"], 105)).toBe(true);
    expect(saidMinutes(["2 horas y 15 minutos"], 135)).toBe(true);
    expect(saidMinutes(["1,5 horas"], 90)).toBe(true);
    expect(saidMinutes(["dos horas"], 120)).toBe(true);
    expect(saidMinutes(["hora y cuarto"], 75)).toBe(true);
  });
  it("números en palabras", () => {
    expect(saidMinutes(["nadé cuarenta minutos"], 40)).toBe(true);
    expect(saidMinutes(["cuarenta y cinco minutos"], 45)).toBe(true);
    expect(saidMinutes(["cincuenta y cinco minutos"], 55)).toBe(true);
    expect(saidMinutes(["setenta minutos de tenis"], 70)).toBe(true);
    expect(saidMinutes(["veintidós minutos"], 22)).toBe(true);
    expect(saidMinutes(["noventa minutos"], 90)).toBe(true);
  });
  it("formas comunes (revisión): hora y veinte, 1:30h, 45', 40min, 2 hrs", () => {
    expect(saidMinutes(["hora y veinte de tenis"], 80)).toBe(true);
    expect(saidMinutes(["hora y 45"], 105)).toBe(true);
    expect(saidMinutes(["una hora y veinte"], 80)).toBe(true);
    expect(saidMinutes(["1:30h en el cerro"], 90)).toBe(true);
    expect(saidMinutes(["45'"], 45)).toBe(true);
    expect(saidMinutes(["40min"], 40)).toBe(true);
    expect(saidMinutes(["hice 2 hrs"], 120)).toBe(true);
  });
  it("minutos con decimales: no", () => {
    expect(saidMinutes(["45 minutos"], 45.4)).toBe(false);
  });
  it("lo que no dijo: falso (por ejemplo, los minutos del plan)", () => {
    expect(saidMinutes(["Ayer jugué la pichanga de fútbol."], 90)).toBe(false);
    expect(saidMinutes(["nadé 1.500 metros"], 1500)).toBe(false);
    expect(saidMinutes(["troté 5 km"], 5)).toBe(false);
    expect(saidMinutes([], 30)).toBe(false);
    // Sin cortar números: "1500 metros" no dice 150 ni 15 minutos; "5,2 km" no dice 5 minutos.
    expect(saidMinutes(["nadé 1500 metros"], 150)).toBe(false);
    expect(saidMinutes(["nadé 1500 metros"], 15)).toBe(false);
    expect(saidMinutes(["troté 5,2 km"], 5)).toBe(false);
  });
  it("busca en todos los mensajes de la persona (pudo decirlo antes)", () => {
    expect(saidMinutes(["Jugué tenis ayer", "fueron 50 minutos, intenso"], 50)).toBe(true);
  });
});

describe("saidDistanceM: ¿la persona dijo esa distancia?", () => {
  it("km, metros y miles con punto o coma", () => {
    expect(saidDistanceM(["troté 5 km"], 5000)).toBe(true);
    expect(saidDistanceM(["troté 5,2 kilómetros"], 5200)).toBe(true);
    expect(saidDistanceM(["nadé 1.500 metros"], 1500)).toBe(true);
    expect(saidDistanceM(["nadé 1500"], 1500)).toBe(true);
    expect(saidDistanceM(["nadé 1,5 km"], 1500)).toBe(true);
    expect(saidDistanceM(["un kilómetro"], 1000)).toBe(true);
  });
  it("medios kilómetros", () => {
    expect(saidDistanceM(["troté medio km"], 500)).toBe(true);
    expect(saidDistanceM(["troté 3 km y medio"], 3500)).toBe(true);
    expect(saidDistanceM(["un km y medio nadando"], 1500)).toBe(true);
    expect(saidDistanceM(["5k"], 5000)).toBe(true);
    expect(saidDistanceM(["10.5 km"], 10500)).toBe(true);
  });
  it("horas del día, fechas y tiempos no son distancias", () => {
    expect(saidDistanceM(["a las 7 troté"], 7000)).toBe(false);
    expect(saidDistanceM(["el 15/12 troté"], 15000)).toBe(false);
    expect(saidDistanceM(["troté 30 min en 5k"], 30000)).toBe(false);
    expect(saidDistanceM(["45'"], 45000)).toBe(false);
    expect(saidDistanceM(["1h20 de cerro"], 20000)).toBe(false);
    expect(saidDistanceM(["1:45 de trekking"], 45000)).toBe(false);
  });
  it("un número suelto chico puede ser km ('troté 5 en 30')", () => {
    expect(saidDistanceM(["troté 5 en 30"], 5000)).toBe(true);
  });
  it("lo que no dijo: falso", () => {
    expect(saidDistanceM(["troté 30 minutos"], 5000)).toBe(false);
    expect(saidDistanceM(["nadé 40 minutos"], 1500)).toBe(false);
    expect(saidDistanceM(["nadé 40 minutos"], 4000)).toBe(false);
    expect(saidDistanceM(["troté 52 minutos"], 5000)).toBe(false);
  });
});
