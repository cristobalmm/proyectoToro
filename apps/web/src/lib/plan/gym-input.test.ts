import { describe, expect, it } from "vitest";
import {
  copyDraft,
  draftOf,
  draftsFromForm,
  emptyDraft,
  exercisesToSend,
  gymWeekBySession,
  isBlankDraft,
  parseGymDrafts,
  type GymDraft,
  type GymWeekRow,
} from "./gym-input";

const d = (exercise: string, sets: string, reps: string, kg = ""): GymDraft => ({ exercise, sets, reps, kg });

describe("parseGymDrafts", () => {
  it("lee filas con kg decimal con coma o punto, y kg vacío como peso corporal", () => {
    expect(parseGymDrafts([d(" Press  de banca ", "3", "10", "42,5"), d("Dominadas", "3", "8"), d("Remo", "4", "12", "30.5")])).toEqual({
      ok: true,
      rows: [
        { exercise: "Press de banca", sets: 3, reps: 10, kg: 42.5 },
        { exercise: "Dominadas", sets: 3, reps: 8, kg: null },
        { exercise: "Remo", sets: 4, reps: 12, kg: 30.5 },
      ],
    });
  });

  it("ignora filas en blanco y sin filas es válido (solo el tiempo)", () => {
    expect(parseGymDrafts([emptyDraft(), d("Sentadilla", "5", "5", "80"), emptyDraft()])).toEqual({
      ok: true,
      rows: [{ exercise: "Sentadilla", sets: 5, reps: 5, kg: 80 }],
    });
    expect(parseGymDrafts([])).toEqual({ ok: true, rows: [] });
    expect(parseGymDrafts([emptyDraft()])).toEqual({ ok: true, rows: [] });
  });

  it("marca el campo con problema en la fila correcta, contando las filas en blanco", () => {
    const r = parseGymDrafts([emptyDraft(), d("", "3", "10", "40"), d("Curl", "0", "abc", "22,3")]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]).toBeNull();
    expect(r.errors[1]).toEqual({ exercise: "Escribe el ejercicio." });
    expect(r.errors[2]).toEqual({
      sets: "Series: un número entero de 1 a 20.",
      reps: "Repeticiones: un número entero de 1 a 100.",
      kg: "Peso en pasos de 0,5 kg (ej.: 22,5).",
    });
  });

  it.each(["0", "-5", "600", "4,", "1e2", "diez"])("rechaza el peso «%s»", (kg) => {
    const r = parseGymDrafts([d("Press", "3", "10", kg)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.kg).toMatch(/^Peso: más de 0/);
  });

  it.each(["2.5", "1e1", " ", "3 "])("series «%s»: solo enteros (con espacios en los bordes se aceptan)", (sets) => {
    const r = parseGymDrafts([d("Press", sets, "10", "40")]);
    expect(r.ok).toBe(sets === "3 ");
  });

  it("más de 30 ejercicios es un error del formulario", () => {
    const r = parseGymDrafts(Array.from({ length: 31 }, () => d("Press", "3", "10", "40")));
    expect(r).toMatchObject({ ok: false, formError: "Máximo 30 ejercicios por sesión." });
  });

  it("nombre de más de 60 caracteres", () => {
    const r = parseGymDrafts([d("a".repeat(61), "3", "10")]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toEqual({ exercise: "Máximo 60 caracteres." });
  });
});

describe("draftOf e isBlankDraft", () => {
  it("vuelve al formulario con coma decimal", () => {
    expect(draftOf({ exercise: "Press", sets: 3, reps: 10, kg: 42.5 })).toMatchObject(d("Press", "3", "10", "42,5"));
    expect(draftOf({ exercise: "Dominadas", sets: 3, reps: 8, kg: null })).toMatchObject(d("Dominadas", "3", "8", ""));
  });
  it("una fila con solo espacios está en blanco", () => {
    expect(isBlankDraft(d("  ", " ", "", " "))).toBe(true);
    expect(isBlankDraft(d("", "", "", "5"))).toBe(false);
  });
});

describe("draftsFromForm", () => {
  it("lee el JSON del formulario", () => {
    expect(draftsFromForm(JSON.stringify([d("Press", "3", "10", "40")]))).toEqual([d("Press", "3", "10", "40")]);
  });
  it.each([null, "no-json", "{}", JSON.stringify([{ exercise: 1, sets: "", reps: "", kg: "" }]), JSON.stringify([null])])(
    "forma rara → null (%s)",
    (raw) => {
      expect(draftsFromForm(raw)).toBeNull();
    },
  );
});

describe("exercisesToSend (qué va en p_exercises)", () => {
  const raw = (rows: GymDraft[]) => JSON.stringify(rows);
  it("otro deporte o sin campo de filas: no se manda nada (la base conserva)", () => {
    expect(exercisesToSend({ sportId: "football", raw: raw([d("Press", "3", "10", "40")]), hadExercises: true })).toEqual({ kind: "skip" });
    expect(exercisesToSend({ sportId: "gym", raw: null, hadExercises: true })).toEqual({ kind: "skip" });
  });
  it("sin filas y sin ejercicios antes: la llamada de siempre", () => {
    expect(exercisesToSend({ sportId: "gym", raw: raw([]), hadExercises: false })).toEqual({ kind: "skip" });
    expect(exercisesToSend({ sportId: "gym", raw: raw([emptyDraft()]), hadExercises: false })).toEqual({ kind: "skip" });
  });
  it("las quitaste todas (o quedaron en blanco): se manda [] para borrarlas", () => {
    expect(exercisesToSend({ sportId: "gym", raw: raw([]), hadExercises: true })).toEqual({ kind: "send", rows: [] });
    expect(exercisesToSend({ sportId: "gym", raw: raw([emptyDraft()]), hadExercises: true })).toEqual({ kind: "send", rows: [] });
  });
  it("con filas: se mandan", () => {
    expect(exercisesToSend({ sportId: "gym", raw: raw([d("Press", "3", "10", "40")]), hadExercises: false })).toEqual({
      kind: "send",
      rows: [{ exercise: "Press", sets: 3, reps: 10, kg: 40 }],
    });
  });
  it("un campo ilegible nunca se toma como 'sin filas'", () => {
    expect(exercisesToSend({ sportId: "gym", raw: "no-json", hadExercises: true })).toEqual({
      kind: "invalid",
      formError: "Solicitud inválida. Recarga la página e inténtalo de nuevo.",
    });
  });
  it("filas con problemas: invalid con los errores por fila", () => {
    const r = exercisesToSend({ sportId: "gym", raw: raw([d("Press", "0", "10", "40")]), hadExercises: false });
    expect(r).toMatchObject({ kind: "invalid", gym: { ok: false } });
  });
});

describe("identidad de las filas en pantalla", () => {
  it("cada fila nueva o copiada tiene su propia key; el JSON del formulario la ignora", () => {
    const a = emptyDraft();
    const b = copyDraft(a);
    expect(a.key).toBeTruthy();
    expect(b.key).not.toBe(a.key);
    expect(draftsFromForm(JSON.stringify([{ ...d("Press", "3", "10", "40"), key: "x" }]))).toEqual([d("Press", "3", "10", "40")]);
  });
});

describe("gymWeekBySession (qué filas ve la hoja al corregir)", () => {
  const r = (over: Partial<GymWeekRow>): GymWeekRow => ({
    logId: "L1", position: 0, date: "2026-12-08", sessionId: "s1", source: "tap", exercise: "Press", sets: 3, reps: 10, kg: "40.0", ...over,
  });
  it("ordena por fecha, registro y posición, agrupa por sesión y pasa kg a número", () => {
    const w = gymWeekBySession(
      [
        r({ position: 1, exercise: "B", kg: null }),
        r({ sessionId: "s2", logId: "L2", date: "2026-12-09", exercise: "C" }),
        r({ position: 0, exercise: "A", kg: "42.5" }),
        r({ source: "manual", sessionId: "s1", exercise: "X" }),
      ],
      null,
      1000,
    );
    expect(w.state).toBe("ok");
    if (w.state !== "ok") return;
    expect(w.bySession.get("s1")).toEqual([
      { exercise: "A", sets: 3, reps: 10, kg: 42.5 },
      { exercise: "B", sets: 3, reps: 10, kg: null },
    ]);
    expect(w.bySession.get("s2")?.map((x) => x.exercise)).toEqual(["C"]);
  });
  it("falta la tabla (migración sin correr): off", () => {
    expect(gymWeekBySession(null, { code: "42P01" }, 1000)).toEqual({ state: "off" });
    expect(gymWeekBySession(null, { code: "PGRST205" }, 1000)).toEqual({ state: "off" });
  });
  it("otro error o lista en el límite: no disponible (nunca una lista cortada)", () => {
    expect(gymWeekBySession(null, { code: "57014" }, 1000)).toEqual({ state: "unavailable" });
    expect(gymWeekBySession([r({}), r({ position: 1 })], null, 2)).toEqual({ state: "unavailable" });
  });
});
