import { describe, expect, it } from "vitest";
import { addGoalText, alternativeLabel, buildEditRequest, buildLogStep, canRemove, dayOptions, initialStatus, pickLogged, removeGoalText, statusOptions } from "./edit-ui";
import type { SessionView } from "./today-model";

// Semana: lunes 7 … domingo 13 de diciembre de 2026. Hoy: miércoles 9.
const WEEK = "2026-12-07";
const TODAY = "2026-12-09";

describe("dayOptions", () => {
  it("una sesión de hoy en adelante solo se mueve entre hoy y el domingo", () => {
    expect(dayOptions("2026-12-11", TODAY, WEEK)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(dayOptions(TODAY, TODAY, WEEK)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  });

  it("una sesión pasada solo se mueve entre los días pasados de la semana", () => {
    expect(dayOptions("2026-12-08", TODAY, WEEK)).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("el lunes no hay días pasados: solo desde hoy", () => {
    expect(dayOptions(WEEK, WEEK, WEEK)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  });
});

describe("statusOptions", () => {
  it("un día pasado: hecha o no la hice (una pendiente olvidada se corrige así)", () => {
    expect(statusOptions("2026-12-08", TODAY)).toEqual(["done", "skipped"]);
  });

  it("hoy: pendiente, hecha o no la hice", () => {
    expect(statusOptions(TODAY, TODAY)).toEqual(["pending", "done", "skipped"]);
  });

  it("un día futuro: solo pendiente", () => {
    expect(statusOptions("2026-12-10", TODAY)).toEqual(["pending"]);
  });
});

describe("canRemove", () => {
  it("solo pendientes de hoy en adelante", () => {
    expect(canRemove({ date: TODAY, status: "pending" }, TODAY)).toBe(true);
    expect(canRemove({ date: "2026-12-12", status: "pending" }, TODAY)).toBe(true);
    expect(canRemove({ date: "2026-12-08", status: "pending" }, TODAY)).toBe(false);
    expect(canRemove({ date: TODAY, status: "done" }, TODAY)).toBe(false);
    expect(canRemove({ date: "2026-12-12", status: "skipped" }, TODAY)).toBe(false);
  });
});

describe("alternativeLabel", () => {
  it("describe la alternativa en palabras", () => {
    expect(alternativeLabel({ intensity: "moderate" })).toBe("Hacerla moderada");
    expect(alternativeLabel({ durationMin: 49 })).toBe("Dejarla en 49 min");
    expect(alternativeLabel({ date: "2026-12-10" })).toBe("Moverla al jueves 10");
  });

  it("combina varios cambios", () => {
    expect(alternativeLabel({ intensity: "easy", durationMin: 30 })).toBe("Hacerla suave y dejarla en 30 min");
  });

  it("sin cambios no hay etiqueta", () => {
    expect(alternativeLabel({})).toBeNull();
    expect(alternativeLabel(null)).toBeNull();
  });
});

describe("dayOptions — una sesión de hoy ya resuelta no se mueve", () => {
  it("hecha u omitida hoy: solo hoy (moverla borraría tu registro)", () => {
    expect(dayOptions(TODAY, TODAY, WEEK, "done")).toEqual([TODAY]);
    expect(dayOptions(TODAY, TODAY, WEEK, "skipped")).toEqual([TODAY]);
    expect(dayOptions(TODAY, TODAY, WEEK, "pending")).toHaveLength(5);
  });
});

describe("initialStatus", () => {
  it("una pendiente de un día pasado no tiene estado elegido: tienes que marcarlo tú", () => {
    expect(initialStatus({ date: "2026-12-08", status: "pending" }, TODAY)).toBeNull();
  });
  it("si el estado calza con el día, se mantiene", () => {
    expect(initialStatus({ date: "2026-12-08", status: "done" }, TODAY)).toBe("done");
    expect(initialStatus({ date: TODAY, status: "pending" }, TODAY)).toBe("pending");
    expect(initialStatus({ date: "2026-12-10", status: "pending" }, TODAY)).toBe("pending");
  });
});

describe("buildEditRequest", () => {
  const ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
  const session = { id: ID, date: "2026-12-10", sportId: "swimming", durationMin: 45, intensity: "moderate" as const, status: "pending" as const };
  const values = (extra = {}) => ({ date: session.date, sportId: "swimming", durationMin: 45, intensity: "moderate" as const, status: "pending" as const, ...extra });

  it("solo manda lo que cambió", () => {
    expect(buildEditRequest({ session, values: values({ durationMin: 30 }), today: TODAY })).toEqual({
      ok: true,
      request: { kind: "update", sessionId: ID, changes: { durationMin: 30 } },
    });
  });

  it("sin cambios no manda nada", () => {
    expect(buildEditRequest({ session, values: values(), today: TODAY })).toEqual({ ok: false, error: "no_changes" });
  });

  it("una pendiente pasada sin estado elegido no se guarda (nunca se marca hecha por defecto)", () => {
    const past = { ...session, date: "2026-12-08" };
    expect(buildEditRequest({ session: past, values: values({ date: past.date, status: null, durationMin: 30 }), today: TODAY })).toEqual({
      ok: false,
      error: "pick_status",
    });
    expect(buildEditRequest({ session: past, values: values({ date: past.date, status: "done" }), today: TODAY })).toEqual({
      ok: true,
      request: { kind: "update", sessionId: ID, changes: { status: "done" } },
    });
  });

  it("mover una pendiente a otro día futuro sigue pendiente", () => {
    const today = { ...session, date: TODAY };
    expect(buildEditRequest({ session: today, values: values({ date: "2026-12-12", status: "pending" }), today: TODAY })).toEqual({
      ok: true,
      request: { kind: "update", sessionId: ID, changes: { date: "2026-12-12" } },
    });
  });

  it("aplica una alternativa encima de lo elegido", () => {
    const r = buildEditRequest({ session, values: values({ intensity: "hard" }), today: TODAY, override: { intensity: "moderate", durationMin: 49 } });
    expect(r).toEqual({ ok: true, request: { kind: "update", sessionId: ID, changes: { durationMin: 49 } } });
  });

  it("agregar usa los valores (y la fecha de una alternativa)", () => {
    const add = { date: "2026-12-12", sportId: "tennis", durationMin: 60, intensity: "moderate" as const, status: null };
    expect(buildEditRequest({ values: add, today: TODAY })).toEqual({
      ok: true,
      request: { kind: "add", session: { date: "2026-12-12", sportId: "tennis", durationMin: 60, intensity: "moderate" } },
    });
    expect(buildEditRequest({ values: add, today: TODAY, override: { date: "2026-12-13" } })).toMatchObject({
      ok: true,
      request: { kind: "add", session: { date: "2026-12-13" } },
    });
  });
});

describe("textos honestos sobre la meta", () => {
  it("agregar: sube en 1 solo si ese día no contaba y la meta no está en 7", () => {
    expect(addGoalText({ dayCounts: false, weekTargetDays: 3 })).toBe("Es una sesión extra: tu meta de esta semana sube de 3 a 4 días.");
    expect(addGoalText({ dayCounts: true, weekTargetDays: 3 })).toBe("Ese día ya cuenta para tu meta: la meta de esta semana no cambia (3 días).");
    expect(addGoalText({ dayCounts: false, weekTargetDays: 7 })).toBe("Tu meta de esta semana ya está en 7 días: no sube más.");
  });
  it("quitar con 'un día menos': baja solo si ese día queda libre", () => {
    expect(removeGoalText({ otherCounts: false, weekTargetDays: 3 })).toBe("Tu meta de esta semana baja de 3 a 2 días. Tu meta habitual no cambia.");
    expect(removeGoalText({ otherCounts: true, weekTargetDays: 3 })).toBe("Ese día tiene otra sesión, así que sigue contando: tu meta no cambia.");
    expect(removeGoalText({ otherCounts: false, weekTargetDays: 0 })).toBe("Tu meta de esta semana ya está en 0 días.");
    expect(removeGoalText({ otherCounts: false, weekTargetDays: 1 })).toBe("Tu meta de esta semana baja de 1 a 0 días. Tu meta habitual no cambia.");
  });
});

describe("buildLogStep — \"La hice\" siempre pasa por el formulario de registro", () => {
  const base: SessionView = {
    id: "s1", date: TODAY, sportId: "swimming", sportName: "Natación", doneSportId: "swimming", title: "Natación, 45 min",
    durationMin: 45, intensity: "moderate", status: "pending", editedByUser: false, why: [], slot: null, planBLine: null,
  };
  const step = (session: SessionView | undefined, extra = {}, sportName = "Natación") => {
    const s = session ?? base;
    return buildLogStep({
      session,
      values: { date: s.date, sportId: s.sportId, durationMin: s.durationMin, intensity: s.intensity, ...extra },
      sportName,
      today: TODAY,
    });
  };

  it("hoy, sin más cambios: solo se registra, el plan no se edita", () => {
    expect(step(base).request).toBeNull();
    expect(step({ ...base, status: "skipped" }).request).toBeNull();
  });

  it("los minutos y la intensidad son del registro: no cambian lo planificado", () => {
    const r = step(base, { durationMin: 60, intensity: "hard" });
    expect(r.request).toBeNull();
    expect(r.session).toMatchObject({ durationMin: 60, intensity: "hard" });
  });

  it("un día pasado que pasa a hecho sí edita el plan (el motor rearma lo que queda)", () => {
    expect(step({ ...base, date: "2026-12-08" }).request).toEqual({ kind: "update", sessionId: "s1", changes: { status: "done" } });
  });

  it("corregir una hecha sin cambiar día ni deporte: solo el registro, con lo que ya tenía", () => {
    const done = { ...base, date: "2026-12-08", status: "done" as const, logged: { durationMin: 50, distanceM: 2000 } };
    expect(step(done)).toMatchObject({ request: null, session: { logged: { durationMin: 50, distanceM: 2000 } } });
  });

  it("cambiar el deporte de una hecha conserva el tiempo, no la distancia", () => {
    const done = { ...base, status: "done" as const, logged: { durationMin: 50, distanceM: 2000 } };
    const r = step(done, { sportId: "tennis" }, "Tenis");
    expect(r.request).toEqual({ kind: "update", sessionId: "s1", changes: { sportId: "tennis" } });
    expect(r.session).toMatchObject({ sportId: "tennis", sportName: "Tenis", doneSportId: "tennis" });
    expect(r.session.logged).toEqual({ durationMin: 50 });
  });

  const football: SessionView = {
    ...base, date: "2026-12-08", sportId: "football", sportName: "Fútbol", doneSportId: "football",
    alt: { sportId: "running", sportName: "Trote", durationMin: 40 },
  };

  it("el plan B se ofrece solo si no cambiaste el día ni el deporte", () => {
    expect(step(football, {}, "Fútbol").session.alt).toBeDefined();
    expect(step(football, { date: "2026-12-07" }, "Fútbol").session.alt).toBeUndefined();
    expect(step(football, { sportId: "tennis" }, "Tenis").session.alt).toBeUndefined();
  });

  it("mover un plan B hecho: la sesión pasa a ser lo que de verdad hiciste, con su registro", () => {
    const logged = { sportId: "running", durationMin: 38, distanceM: 6000 };
    const r = step({ ...football, status: "done", doneSportId: "running", logged }, { date: "2026-12-07" }, "Fútbol");
    expect(r.request).toEqual({ kind: "update", sessionId: "s1", changes: { date: "2026-12-07", sportId: "running" } });
    expect(r.session).toMatchObject({ sportId: "running", sportName: "Trote", doneSportId: "running", logged });
  });

  it("registrar una sesión que no estaba: se agrega ese día", () => {
    const r = step(undefined, { date: "2026-12-08" });
    expect(r.session).toMatchObject({ id: "", date: "2026-12-08", sportId: "swimming" });
    expect(r.request).toMatchObject({ kind: "add", session: { date: "2026-12-08", sportId: "swimming" } });
  });
});

describe("pickLogged", () => {
  it("con dos sesiones iguales el mismo día, elige la que no tenía registro", () => {
    expect(pickLogged([{ id: "a", logIds: ["l1"] }, { id: "b", logIds: ["l2"] }], ["l1"])).toBe("b");
  });
  it("sin candidatas o con dudas, null: nunca se pisa otro registro", () => {
    expect(pickLogged([], [])).toBeNull();
    expect(pickLogged([{ id: "a", logIds: ["l1"] }], ["l1"])).toBeNull();
    expect(pickLogged([{ id: "a", logIds: [] }, { id: "b", logIds: ["l2"] }], [])).toBeNull();
  });
});
