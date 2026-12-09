import type { CheckinStatus } from "@/app/actions/checkin";
import type { DayStatus, LoggedDetails, TodayModel } from "./today-model";

/** Aplica un cambio de estado a la vista, para mostrarlo antes de que responda el servidor. */
export function applyStatus(m: TodayModel, change: { id: string; status: CheckinStatus; logged?: LoggedDetails }): TodayModel {
  const target = m.todaySessions.find((s) => s.id === change.id);
  if (!target) return m;
  const wasDone = target.status === "done";
  const isDone = change.status === "done";
  const before = wasDone ? (target.logged?.durationMin ?? target.durationMin) : 0;
  const after = isDone ? (change.logged?.durationMin ?? target.logged?.durationMin ?? target.durationMin) : 0;
  const minutes = m.minutes - before + after;
  const todaySessions = m.todaySessions.map((s) =>
    s.id === change.id
      ? { ...s, status: change.status, logged: isDone ? { ...s.logged, ...change.logged, durationMin: after } : undefined }
      : s,
  );
  const todayStatus: DayStatus = todaySessions.some((s) => s.status === "done")
    ? "done"
    : todaySessions.some((s) => s.status === "skipped")
      ? "missed"
      : "planned";
  // La hoja del día lee sessionsByDay: se actualiza igual que todaySessions.
  const sessionsByDay = { ...m.sessionsByDay, [m.today]: todaySessions };
  return { ...m, minutes, todaySessions, sessionsByDay, days: m.days.map((d) => (d.isToday ? { ...d, status: todayStatus } : d)) };
}

