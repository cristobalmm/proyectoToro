import { describe, expect, it } from "vitest";
import type { IcsOccurrence } from "./ics";
import { buildRows, diffEvents, errorCode, isDue } from "./sync-logic";

const NOW = new Date("2026-12-09T15:00:00Z").getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const H = 3600_000;

describe("isDue", () => {
  it("nunca sincronizado → sí; sincronizado hace 1 h → no; hace 4 h → sí", () => {
    expect(isDue({ last_synced_at: null, last_attempt_at: null, fail_count: 0 }, NOW)).toBe(true);
    expect(isDue({ last_synced_at: ago(H), last_attempt_at: ago(H), fail_count: 0 }, NOW)).toBe(false);
    expect(isDue({ last_synced_at: ago(4 * H), last_attempt_at: ago(4 * H), fail_count: 0 }, NOW)).toBe(true);
  });

  it("tras fallar espera 15 min, 1 h y 6 h, aunque se fuerce", () => {
    expect(isDue({ last_synced_at: null, last_attempt_at: ago(10 * 60_000), fail_count: 1 }, NOW, true)).toBe(false);
    expect(isDue({ last_synced_at: null, last_attempt_at: ago(20 * 60_000), fail_count: 1 }, NOW)).toBe(true);
    expect(isDue({ last_synced_at: null, last_attempt_at: ago(50 * 60_000), fail_count: 2 }, NOW)).toBe(false);
    expect(isDue({ last_synced_at: null, last_attempt_at: ago(5 * H), fail_count: 7 }, NOW)).toBe(false);
    expect(isDue({ last_synced_at: null, last_attempt_at: ago(7 * H), fail_count: 7 }, NOW)).toBe(true);
  });
});

const FROM = new Date("2026-12-06T03:00:00Z");
const TO = new Date("2026-12-21T03:00:00Z");
const occ = (key: string, startsAt: string, endsAt: string, title = "Clase", allDay = false): IcsOccurrence => ({
  key, title, allDay, startsAt, endsAt, updatedAt: null,
});
const opts = (overrides = new Map()) => ({
  connectionId: 7,
  kind: "mixed" as const,
  rules: [],
  overrides,
  from: FROM,
  to: TO,
  hashTitle: (t: string) => `h(${t})`,
  now: "2026-12-09T15:00:00.000Z",
});

describe("buildRows", () => {
  it("clasifica, aplica el hash y prefija el id con la conexión", () => {
    const rows = buildRows([occ("a", "2026-12-09T12:00:00Z", "2026-12-09T13:00:00Z", "Viaje a Pucón")], opts());
    expect(rows[0]).toMatchObject({ event_id: "7:a", category: "away", title_hash: "h(Viaje a Pucón)", overridden: false });
  });

  it("respeta una categoría corregida por el usuario", () => {
    const rows = buildRows([occ("a", "2026-12-09T12:00:00Z", "2026-12-09T13:00:00Z", "Viaje a Pucón")], opts(new Map([["7:a", "ignore"]])));
    expect(rows[0]).toMatchObject({ category: "ignore", overridden: true });
  });

  it("filtra fuera de la ventana con el mismo criterio que el borrado, y alarga los eventos de duración 0", () => {
    const rows = buildRows(
      [
        occ("antes", "2026-12-05T12:00:00Z", "2026-12-06T03:00:00Z"),
        occ("borde", "2026-12-21T03:00:00Z", "2026-12-21T04:00:00Z"),
        occ("cero", "2026-12-10T12:00:00Z", "2026-12-10T12:00:00Z"),
      ],
      opts(),
    );
    expect(rows.map((r) => [r.event_id, r.ends_at])).toEqual([["7:cero", "2026-12-10T12:01:00.000Z"]]);
  });

  it("no repite el mismo id", () => {
    const o = occ("a", "2026-12-09T12:00:00Z", "2026-12-09T13:00:00Z");
    expect(buildRows([o, o], opts())).toHaveLength(1);
  });
});

describe("diffEvents", () => {
  const relFrom = new Date("2026-12-09T03:00:00Z");
  const relTo = new Date("2026-12-15T03:00:00Z");
  const row = (event_id: string, starts_at: string, ends_at: string, category = "busy" as const) => ({ event_id, starts_at, ends_at, category });

  it("mismo contenido con otro formato de fecha → sin cambios", () => {
    const a = [row("x", "2026-12-10T12:00:00+00:00", "2026-12-10T13:00:00+00:00")];
    const b = [row("x", "2026-12-10T12:00:00.000Z", "2026-12-10T13:00:00.000Z")];
    expect(diffEvents(a, b, relFrom, relTo)).toEqual({ any: false, relevant: false });
  });

  it("un cambio la semana siguiente se guarda pero no replanifica", () => {
    const b = [row("x", "2026-12-17T12:00:00Z", "2026-12-17T13:00:00Z")];
    expect(diffEvents([], b, relFrom, relTo)).toEqual({ any: true, relevant: false });
  });

  it("un evento de esta semana que desaparece sí es relevante", () => {
    const a = [row("x", "2026-12-11T12:00:00Z", "2026-12-11T13:00:00Z")];
    expect(diffEvents(a, [], relFrom, relTo)).toEqual({ any: true, relevant: true });
  });

  it("un cambio en un día ya pasado no replanifica", () => {
    const b = [row("x", "2026-12-07T12:00:00Z", "2026-12-07T13:00:00Z")];
    expect(diffEvents([], b, relFrom, relTo).relevant).toBe(false);
  });
});

describe("errorCode", () => {
  it("nunca devuelve el mensaje original si no es un código propio", () => {
    expect(errorCode(new Error("invalid line: SUMMARY:Cita médica"))).toBe("ics_error");
    expect(errorCode(new Error("ics_http_404"))).toBe("ics_http_404");
    expect(errorCode(Object.assign(new Error("x"), { name: "TimeoutError" }))).toBe("ics_timeout");
  });
});
