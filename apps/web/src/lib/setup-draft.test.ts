import { describe, expect, it } from "vitest";
import { restoreDraft, sameSetup, serializeDraft, type SetupValues } from "./setup-draft";

const IDS = ["swimming", "gym", "tennis"];
const v = (extra: Partial<SetupValues> = {}): SetupValues => ({
  experience: "regular", targetDays: 3, focus: null, durations: { swimming: 45, gym: null, tennis: null }, slots: ["0_morning", "2_evening"], routine: null, ...extra,
});
const restore = (raw: string | null, saved: SetupValues) => restoreDraft(raw, saved, IDS);

describe("sameSetup", () => {
  it("no depende del orden de los horarios ni de un deporte sin marcar que falta", () => {
    expect(sameSetup(v(), v({ slots: ["2_evening", "0_morning"], durations: { swimming: 45 } }))).toBe(true);
    expect(sameSetup(v(), v({ targetDays: 4 }))).toBe(false);
    expect(sameSetup(v(), v({ focus: "swimming" }))).toBe(false);
    expect(sameSetup(v(), v({ durations: { swimming: 50 } }))).toBe(false);
    expect(sameSetup(v(), v({ slots: ["0_morning"] }))).toBe(false);
  });
});

describe("restoreDraft", () => {
  it("devuelve lo que cambiaste sin guardar", () => {
    const edited = v({ targetDays: 4, durations: { swimming: 50, gym: 60, tennis: null }, slots: ["0_morning", "5_morning"], focus: "gym" });
    const got = restore(serializeDraft(v(), edited), v());
    expect(got && sameSetup(got, edited)).toBe(true);
  });

  it("si lo guardado cambió por otro lado, conserva las dos cosas", () => {
    // Marcaste gimnasio sin guardar; después aceptaste subir la meta a 4 desde Inicio.
    const got = restore(serializeDraft(v(), v({ durations: { swimming: 45, gym: 60 } })), v({ targetDays: 4 }));
    expect(got).toMatchObject({ targetDays: 4, durations: { swimming: 45, gym: 60 } });
  });

  it("conserva la experiencia que elegiste, y un borrador de antes de esa pregunta no la borra (ADR 0045)", () => {
    expect(restore(serializeDraft(v(), v({ experience: "beginner" })), v())).toMatchObject({ experience: "beginner" });
    const old = JSON.stringify({ v: 1, base: { ...v(), experience: undefined }, values: { ...v({ targetDays: 4 }), experience: undefined } });
    expect(restore(old, v({ experience: "beginner" }))).toMatchObject({ experience: "beginner", targetDays: 4 });
  });

  it("recupera el plan fijo que no guardaste, sin los deportes que ya no están (ADR 0047)", () => {
    const own = ["0_morning_swimming", "2_morning_gym"];
    expect(restore(serializeDraft(v(), v({ routine: own })), v())).toMatchObject({ routine: ["0_morning_swimming"] });
    // Un borrador de antes de esta opción no borra el plan guardado.
    const old = JSON.stringify({ v: 1, base: { ...v(), routine: undefined }, values: { ...v({ targetDays: 4 }), routine: undefined } });
    expect(restore(old, v({ routine: ["0_morning_swimming"] }))).toMatchObject({ routine: ["0_morning_swimming"], targetDays: 4 });
    // Volver a "que la app lo arme" también es un cambio.
    expect(restore(serializeDraft(v({ routine: own }), v()), v({ routine: own }))).toMatchObject({ routine: null });
  });

  it("sin diferencias con lo guardado no hay nada que recuperar", () => {
    expect(restore(serializeDraft(v(), v({ targetDays: 4 })), v({ targetDays: 4 }))).toBeNull();
  });

  it("enviado y guardado: no revive, aunque la meta cambie después", () => {
    const raw = serializeDraft(v(), v({ targetDays: 4 }), true);
    expect(restore(raw, v({ targetDays: 5 }))).toBeNull();
  });

  it("enviado pero no guardado (p. ej. la sesión venció): se recupera", () => {
    expect(restore(serializeDraft(v(), v({ targetDays: 4 }), true), v())).toMatchObject({ targetDays: 4 });
  });

  it("el foco siempre es un deporte marcado", () => {
    const got = restore(serializeDraft(v({ focus: "swimming" }), v({ focus: "swimming", targetDays: 4 })), v({ focus: null, durations: { gym: 60 } }));
    expect(got).toMatchObject({ targetDays: 4, focus: null });
    const gone = restore(serializeDraft(v(), v({ focus: "swimming" })), v({ durations: { gym: 60 } }));
    expect(gone).toBeNull();
  });

  it("ignora lo que no entiende: otra versión, datos alterados o deportes que ya no existen", () => {
    for (const raw of [null, "", "{", "null", "[]", '{"v":9}', '{"v":1,"base":{},"values":{}}']) expect(restore(raw, v())).toBeNull();
    const odd = serializeDraft(v(), v({ targetDays: 99, durations: { swimming: 9999, surf: 60 } as never, slots: ["0_morning", "2_evening", "9_noche"] }));
    expect(restore(odd, v())).toBeNull();
  });
});
