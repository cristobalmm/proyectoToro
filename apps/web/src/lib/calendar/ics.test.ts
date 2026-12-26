import ICAL from "ical.js";
import { describe, expect, it } from "vitest";
import { calendarName, parseIcs } from "./ics";
import { toDayEvent } from "./local";

const TZ = "America/Santiago";
const FROM = new Date("2026-12-07T03:00:00Z"); // lunes 7 dic 00:00 Santiago
const TO = new Date("2026-12-14T03:00:00Z");

const VTZ = `BEGIN:VTIMEZONE
TZID:America/Santiago
BEGIN:STANDARD
DTSTART:19700405T000000
TZOFFSETFROM:-0300
TZOFFSETTO:-0400
RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700906T000000
TZOFFSETFROM:-0400
TZOFFSETTO:-0300
RRULE:FREQ=YEARLY;BYMONTH=9;BYDAY=1SU
END:DAYLIGHT
END:VTIMEZONE`;

const cal = (...events: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//ES", VTZ, ...events, "END:VCALENDAR"].join("\r\n");

const ev = (lines: string) => `BEGIN:VEVENT\r\nDTSTAMP:20261201T000000Z\r\n${lines.trim().split("\n").map((l) => l.trim()).join("\r\n")}\r\nEND:VEVENT`;

describe("parseIcs", () => {
  it("evento con zona horaria → instante correcto y día local correcto", () => {
    const out = parseIcs(cal(ev(`
      UID:a1
      SUMMARY:Interrogación 2 IIC2154
      DTSTART;TZID=America/Santiago:20261209T183000
      DTEND;TZID=America/Santiago:20261209T200000`)), FROM, TO, TZ);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Interrogación 2 IIC2154", allDay: false, startsAt: "2026-12-09T21:30:00.000Z" });
    expect(toDayEvent({ ...out[0]!, category: "quiz" }, TZ)).toMatchObject({ startDate: "2026-12-09", startMin: 1110, endMin: 1200 });
  });

  it("día completo de varios días (DTEND exclusivo)", () => {
    const out = parseIcs(cal(ev(`
      UID:v1
      SUMMARY:Vacaciones en el sur
      DTSTART;VALUE=DATE:20261211
      DTEND;VALUE=DATE:20261214`)), FROM, TO, TZ);
    expect(toDayEvent({ ...out[0]!, category: "away" }, TZ)).toMatchObject({ startDate: "2026-12-11", endDate: "2026-12-13" });
  });

  it("expande una repetición semanal, respeta EXDATE y una excepción movida", () => {
    const out = parseIcs(
      cal(
        ev(`
          UID:pega
          SUMMARY:Pega
          DTSTART;TZID=America/Santiago:20261102T090000
          DTEND;TZID=America/Santiago:20261102T130000
          RRULE:FREQ=WEEKLY;BYDAY=MO,WE
          EXDATE;TZID=America/Santiago:20261209T090000`),
        ev(`
          UID:pega
          RECURRENCE-ID;TZID=America/Santiago:20261207T090000
          SUMMARY:Pega (cambio de horario)
          DTSTART;TZID=America/Santiago:20261207T150000
          DTEND;TZID=America/Santiago:20261207T180000`),
      ),
      FROM,
      TO,
      TZ,
    );
    // Lunes 7 movido a la tarde; miércoles 9 eliminado.
    expect(out.map((o) => [o.title, o.startsAt])).toEqual([["Pega (cambio de horario)", "2026-12-07T18:00:00.000Z"]]);
  });

  it("omite cancelados y lo que está fuera del rango", () => {
    const out = parseIcs(
      cal(
        ev(`UID:c
          SUMMARY:Cancelado
          STATUS:CANCELLED
          DTSTART:20261209T150000Z
          DTEND:20261209T160000Z`),
        ev(`UID:f
          SUMMARY:Otra semana
          DTSTART:20261220T150000Z
          DTEND:20261220T160000Z`),
      ),
      FROM,
      TO,
      TZ,
    );
    expect(out).toEqual([]);
  });

  it("una repetición diaria desde 2020 entrega exactamente los 7 días de la semana (y no se cuelga)", () => {
    const out = parseIcs(cal(ev(`
      UID:d
      SUMMARY:Diario
      DTSTART:20200101T120000Z
      DTEND:20200101T130000Z
      RRULE:FREQ=DAILY`)), FROM, TO, TZ);
    expect(out).toHaveLength(7);
  });

  it("una repetición semanal que empezó en 2015 sigue apareciendo", () => {
    const out = parseIcs(cal(ev(`
      UID:w
      SUMMARY:Pega
      DTSTART;TZID=America/Santiago:20150105T090000
      DTEND;TZID=America/Santiago:20150105T130000
      RRULE:FREQ=WEEKLY;BYDAY=MO,WE`)), FROM, TO, TZ);
    expect(out.map((o) => o.startsAt)).toEqual(["2026-12-07T12:00:00.000Z", "2026-12-09T12:00:00.000Z"]);
  });

  it("una ocurrencia anterior movida a una fecha lejana no corta la repetición", () => {
    const out = parseIcs(
      cal(
        ev(`UID:m
          SUMMARY:Diario
          DTSTART:20261201T120000Z
          DTEND:20261201T130000Z
          RRULE:FREQ=DAILY`),
        ev(`UID:m
          RECURRENCE-ID:20261202T120000Z
          SUMMARY:Movido a enero
          DTSTART:20270115T120000Z
          DTEND:20270115T130000Z`),
      ),
      FROM,
      TO,
      TZ,
    );
    expect(out).toHaveLength(7);
  });

  it("una ocurrencia de la semana siguiente movida a esta semana sí aparece", () => {
    const out = parseIcs(
      cal(
        ev(`UID:n
          SUMMARY:Semanal
          DTSTART:20261116T120000Z
          DTEND:20261116T130000Z
          RRULE:FREQ=WEEKLY`),
        ev(`UID:n
          RECURRENCE-ID:20261214T120000Z
          SUMMARY:Adelantado
          DTSTART:20261211T120000Z
          DTEND:20261211T130000Z`),
      ),
      FROM,
      TO,
      TZ,
    );
    expect(out.map((o) => o.title)).toEqual(["Semanal", "Adelantado"]);
  });

  it("la zona horaria de un archivo no queda registrada para el siguiente", () => {
    const fake = cal(
      "BEGIN:VTIMEZONE\r\nTZID:Europe/Madrid\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000\r\nTZOFFSETFROM:+0500\r\nTZOFFSETTO:+0500\r\nEND:STANDARD\r\nEND:VTIMEZONE",
    );
    parseIcs(fake, FROM, TO, TZ);
    expect(ICAL.TimezoneService.has("Europe/Madrid")).toBe(false);
  });

  it("dos eventos sueltos con el mismo UID se conservan", () => {
    const out = parseIcs(
      cal(
        ev(`UID:dup
          SUMMARY:Uno
          DTSTART:20261208T120000Z
          DTEND:20261208T130000Z`),
        ev(`UID:dup
          SUMMARY:Dos
          DTSTART:20261210T120000Z
          DTEND:20261210T130000Z`),
      ),
      FROM,
      TO,
      TZ,
    );
    expect(out.map((o) => o.title)).toEqual(["Uno", "Dos"]);
  });

  it("hora flotante (sin zona) se interpreta en la zona del usuario", () => {
    const out = parseIcs(cal(ev(`
      UID:fl
      SUMMARY:Matrimonio
      DTSTART:20261212T180000
      DTEND:20261212T230000`)), FROM, TO, TZ);
    expect(out[0]!.startsAt).toBe("2026-12-12T21:00:00.000Z");
  });
});

describe("parseIcs — rendimiento", () => {
  it("5 repeticiones diarias desde el año 2000 (con hora flotante) se leen rápido", () => {
    const events = [1, 2, 3, 4, 5].map((i) =>
      ev(`UID:r${i}
        SUMMARY:Diario ${i}
        DTSTART:2000010${i}T0${i}0000
        DTEND:2000010${i}T0${i}3000
        RRULE:FREQ=DAILY`),
    );
    const t0 = performance.now();
    const out = parseIcs(cal(...events), FROM, TO, TZ);
    const ms = performance.now() - t0;
    expect(out).toHaveLength(35);
    expect(ms).toBeLessThan(1500);
  });

  it("un archivo con repeticiones absurdas se rechaza con un código, sin colgarse", () => {
    const events = [1, 2, 3, 4, 5, 6, 7].map((i) =>
      ev(`UID:m${i}
        SUMMARY:Cada minuto
        DTSTART:20250101T000${i}00Z
        DTEND:20250101T000${i}30Z
        RRULE:FREQ=MINUTELY`),
    );
    const t0 = performance.now();
    expect(() => parseIcs(cal(...events), FROM, TO, TZ)).toThrow("ics_too_complex");
    expect(performance.now() - t0).toBeLessThan(5000);
  });

  it("un evento suelto conserva su clave aunque cambie de hora", () => {
    const at = (h: string) => parseIcs(cal(ev(`UID:k
      SUMMARY:Reunión
      DTSTART:20261209T${h}0000Z
      DTEND:20261209T${h}3000Z`)), FROM, TO, TZ)[0]!.key;
    expect(at("12")).toBe(at("15"));
  });
});

describe("calendarName", () => {
  const head = (line: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${line}\r\nBEGIN:VEVENT\r\nSUMMARY:x\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  it("lee el nombre, con escapes y líneas partidas", () => {
    expect(calendarName(head("X-WR-CALNAME:Pruebas\\, y m\r\n ás"))).toBe("Pruebas, y más");
    expect(calendarName(head("X-WR-CALNAME;VALUE=TEXT:Examen"))).toBe("Examen");
  });
  it("sin nombre devuelve vacío y no mira dentro de los eventos", () => {
    expect(calendarName(head("X-OTRO:1"))).toBe("");
    expect(calendarName("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nX-WR-CALNAME:no\r\nEND:VEVENT")).toBe("");
  });
});
