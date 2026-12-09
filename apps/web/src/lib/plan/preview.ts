import type { SessionLog } from "@coach/core";
import { buildTodayModel, type PlanSessionRow, type TodayModel } from "./today-model";

/** DATOS DE EJEMPLO solo para la vista previa sin Supabase (desarrollo local y capturas). */
const WEEK = "2026-11-30";
const TODAY = "2026-12-04";
const NAMES = { swimming: "Natación", tennis: "Tenis" };

const row = (id: string, date: string, sportId: string, durationMin: number, status: PlanSessionRow["status"]): PlanSessionRow => ({
  id, date, sportId, durationMin, intensity: "moderate", status,
});
const log = (date: string, sportId: string, durationMin: number, distanceM?: number, intensity?: SessionLog["intensity"]): SessionLog => ({
  date, sportId, durationMin, distanceM, intensity, source: "tap",
});

/** Semanas anteriores de ejemplo (para racha, promedio de esfuerzo y ritmo). */
const HISTORY: SessionLog[] = [
  log("2026-11-02", "swimming", 45, 1500), log("2026-11-04", "tennis", 60, undefined, "moderate"), log("2026-11-06", "swimming", 45, 1600),
  log("2026-11-09", "swimming", 45, 1550), log("2026-11-11", "tennis", 60, undefined, "hard"), log("2026-11-13", "swimming", 40, 1500),
  log("2026-11-16", "swimming", 45, 1650), log("2026-11-17", "tennis", 60, undefined, "moderate"), log("2026-11-19", "swimming", 45, 1700),
  log("2026-11-23", "swimming", 45, 1700), log("2026-11-25", "tennis", 90, undefined, "hard"), log("2026-11-27", "swimming", 45, 1750),
];

export function previewModel(demo: "swimming" | "tennis"): { model: TodayModel; today: string } {
  const swimming = {
    sessions: [
      row("p1", "2026-11-30", "swimming", 42, "done"),
      row("p2", "2026-12-02", "tennis", 60, "skipped"),
      row("p3", "2026-12-03", "swimming", 42, "done"),
      row("p4", TODAY, "swimming", 45, "pending"),
      row("p5", "2026-12-05", "swimming", 45, "pending"),
    ],
    logs: [log("2026-11-30", "swimming", 42, 1600), log("2026-12-03", "swimming", 42, 1650)],
  };
  const tennis = {
    sessions: [
      row("t1", "2026-11-30", "tennis", 60, "done"),
      row("t2", "2026-12-02", "swimming", 42, "done"),
      row("t3", TODAY, "tennis", 60, "pending"),
      row("t4", "2026-12-06", "swimming", 45, "pending"),
    ],
    logs: [log("2026-11-30", "tennis", 60), log("2026-12-02", "swimming", 42)],
  };
  const d = demo === "tennis" ? tennis : swimming;
  return {
    model: buildTodayModel({
      weekStart: WEEK,
      today: TODAY,
      sportNames: NAMES,
      ...d,
      history: [...HISTORY, ...d.logs],
      targetDays: 3,
      // Solo para dibujar la edición en la vista previa: nunca se guarda (preview).
      planId: "preview",
      userSports: demo === "tennis" ? ["tennis", "swimming"] : ["swimming", "tennis"],
      weightKg: 70,
    }),
    today: TODAY,
  };
}
