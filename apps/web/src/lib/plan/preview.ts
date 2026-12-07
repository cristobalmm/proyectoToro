import type { SessionLog } from "@coach/core";
import { buildTodayModel, type PlanSessionRow, type TodayModel } from "./today-model";

/** DATOS DE EJEMPLO solo para la vista previa sin Supabase (desarrollo local y capturas). */
const WEEK = "2026-11-30";
const TODAY = "2026-12-04";
const NAMES = { swimming: "Natación", tennis: "Tenis" };

const row = (id: string, date: string, sportId: string, durationMin: number, status: PlanSessionRow["status"]): PlanSessionRow => ({
  id, date, sportId, durationMin, intensity: "moderate", status,
});
const log = (date: string, sportId: string, durationMin: number): SessionLog => ({ date, sportId, durationMin, source: "tap" });

export function previewModel(demo: "swimming" | "tennis"): { model: TodayModel; today: string } {
  const swimming = {
    sessions: [
      row("p1", "2026-11-30", "swimming", 42, "done"),
      row("p2", "2026-12-02", "tennis", 60, "skipped"),
      row("p3", "2026-12-03", "swimming", 42, "done"),
      row("p4", TODAY, "swimming", 45, "pending"),
      row("p5", "2026-12-05", "swimming", 45, "pending"),
    ],
    logs: [log("2026-11-30", "swimming", 42), log("2026-12-03", "swimming", 42)],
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
  return { model: buildTodayModel({ weekStart: WEEK, today: TODAY, goal: 150, sportNames: NAMES, ...d }), today: TODAY };
}
