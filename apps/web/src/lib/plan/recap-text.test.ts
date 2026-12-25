import { guidableGroups, weekRecap, type GymRow, type SessionLog } from "@coach/core";
import { describe, expect, it } from "vitest";
import { listEs, musclesText } from "./muscle-text";
import { recapView } from "./recap-text";

const NAMES: Record<string, string> = { swimming: "Natación", hiking: "Trekking", gym: "Gimnasio", bodyweight: "Peso corporal" };
const log = (date: string, sportId: string, durationMin: number): SessionLog => ({ date, sportId, durationMin, source: "tap" });
const bench: GymRow = { exercise: "Press de banca", sets: 3, reps: 10, kg: 40 };
const view = (logs: SessionLog[], gym: { date: string; rows: GymRow[] }[] = [], targetDays = 3, sports = ["gym"], unmarked = 0) =>
  recapView(weekRecap({ weekStart: "2026-12-14", today: "2026-12-21", logs, gym, targetDays })!, (id) => NAMES[id] ?? id, { closed: true, guidable: guidableGroups(sports), unmarked });
const WEEK = [log("2026-12-14", "gym", 50), log("2026-12-16", "hiking", 120), log("2026-12-20", "swimming", 45)];
const GYM = [{ date: "2026-12-14", rows: [bench] }];

describe("cierre de semana", () => {
  it("la semana de ejemplo: pecho el lunes, piernas el miércoles, cardio el domingo", () => {
    const v = view(WEEK, GYM);
    expect(v.title).toBe("Buena semana: cumpliste tus 3 días");
    expect(v.lead).toBe("Combinaste cardio (2 días) y fuerza (1 día).");
    expect(v.days).toEqual([
      { day: "Lunes", items: ["Gimnasio, 50 min: pecho y brazos, con press de banca."] },
      { day: "Miércoles", items: ["Trekking, 2 h: cardio y piernas (glúteos, cuádriceps y pantorrillas)."] },
      { day: "Domingo", items: ["Natación, 45 min: cardio y pecho, espalda, hombros y brazos. El core ayudó a estabilizar."] },
    ]);
    expect(v.balance[0]).toBe("Lo que más se repitió: pecho y brazos (2 días o más).");
    expect(v.balance[1]).toBe("Sin ser el foco de ninguna sesión: core e isquiotibiales. Tu próxima guía de fuerza considera core.");
  });

  it("sin cumplir la meta no dice que fue una buena semana", () => {
    const v = view(WEEK, GYM, 4);
    expect(v.title).toBe("Entrenaste 3 de 4 días");
    expect(v.lead).toMatch(/^Te faltó 1 día para tu meta/);
    expect(JSON.stringify(v)).not.toMatch(/[Bb]uena semana|[Gg]ran semana/);
  });

  it("con sesiones sin marcar no habla de faltas ni de grupos que faltaron", () => {
    const v = view(WEEK, GYM, 4, ["gym"], 1);
    expect(v.title).toBe("Llevas 3 de 4 días");
    expect(v.lead).toBe("Queda 1 sesión sin marcar: si la hiciste, regístrala y este cierre se actualiza. Combinaste cardio (2 días) y fuerza (1 día).");
    expect(v.balance.join(" ")).not.toContain("Sin ser el foco");
    expect(view(WEEK, GYM, 3, ["gym"], 2).title).toBe("Buena semana: cumpliste tus 3 días");
  });

  it("gimnasio sin ejercicios: no inventa músculos ni dice qué faltó", () => {
    const v = view(WEEK);
    expect(v.days[0]!.items[0]).toContain("no podemos decir qué músculos");
    expect(v.balance.join(" ")).not.toContain("Sin ser el foco");
    expect(v.balance.join(" ")).toContain("Si anotas tus ejercicios");
  });

  it("dos gimnasios el mismo día y uno sin anotar: tampoco dice qué faltó", () => {
    const v = view([...WEEK, log("2026-12-14", "gym", 30)], GYM);
    expect(v.balance.join(" ")).not.toContain("Sin ser el foco");
  });

  it("no promete una guía de fuerza a quien no hace fuerza", () => {
    expect(view([log("2026-12-16", "hiking", 60)], [], 1, ["hiking"]).balance.join(" ")).not.toContain("guía de fuerza");
  });

  it("compara con la semana anterior solo si subió", () => {
    expect(view([...WEEK, log("2026-12-08", "swimming", 30)], GYM).lead).toContain("Fue 2 días más que la semana anterior");
    const more = ["07", "08", "09", "10"].map((d) => log(`2026-12-${d}`, "swimming", 30));
    expect(view([...WEEK, ...more], GYM).lead).not.toContain("semana anterior");
  });
});

describe("nombres de músculos", () => {
  it("usa e antes de i, y agrupa las piernas", () => {
    expect(listEs(["glúteos", "isquiotibiales"])).toBe("glúteos e isquiotibiales");
    expect(musclesText(["core", "glutes", "quads", "hamstrings", "calves"])).toBe("core y piernas");
  });
});
