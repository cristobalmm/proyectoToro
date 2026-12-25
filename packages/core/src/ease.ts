import { addDays, isIsoDate, weekdayOf } from "./dates";
import { effectiveIntensity, loggedHardDates, PLAN_V2, type PlanContextV2 } from "./planner";
import type { PlannedSession, PlanReason } from "./types";

/**
 * Una sesión resultó más dura que lo planificado: baja lo que viene sin rehacer la semana (ADR 0036). Puro: sin I/O.
 * - El día siguiente a uno exigente queda suave.
 * - Si con lo registrado ya van más exigentes que 1 de cada 3, la próxima exigente del motor baja a moderada.
 * Mismos días, deportes y duraciones; nunca toca lo hecho ni lo que editaste tú. Devuelve null si no hay nada que bajar.
 */
export function easeAfterHard<T extends PlannedSession>(sessions: T[], ctx: PlanContextV2): T[] | null {
  if (!isIsoDate(ctx.weekStart) || weekdayOf(ctx.weekStart) !== 0 || !isIsoDate(ctx.fromDate)) return null;
  const canEase = (s: PlannedSession) => s.status === "pending" && s.date >= ctx.fromDate && s.editedByUser !== true;
  const isHard = (s: PlannedSession) => effectiveIntensity(s, ctx) === "hard";

  const logged = loggedHardDates(ctx);
  const hardDays = new Set(logged);
  if (ctx.prevHardDate === addDays(ctx.weekStart, -1)) hardDays.add(ctx.prevHardDate);

  let changed = false;
  const out = sessions.map((s): T => {
    if (!canEase(s) || s.intensity === "easy" || !hardDays.has(addDays(s.date, -1))) return s;
    changed = true;
    return { ...s, intensity: "easy", purpose: "recovery", ...withReason(s, "recovery") };
  });

  // La cuota solo se revisa si algo fue más duro que lo planificado: si no, el exceso viene de otra cosa (p. ej. una
  // sesión que no hiciste) y no se explica con este registro.
  const done = sessions.filter((s) => s.status === "done");
  const harder =
    done.some((s) => isHard(s) && s.intensity !== "hard") || logged.some((d) => !done.some((s) => s.date === d));
  if (harder) {
    const active = out.filter((s) => s.status === "done" || (s.status === "pending" && s.date >= ctx.fromDate));
    let extra = active.filter(isHard).length - Math.floor(active.length / PLAN_V2.HARD_EVERY);
    const next = out
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => canEase(s) && s.intensity === "hard")
      .sort((a, b) => (a.s.date < b.s.date ? -1 : a.s.date > b.s.date ? 1 : 0));
    for (const { s, i } of next) {
      if (extra <= 0) break;
      out[i] = { ...s, intensity: "moderate", purpose: "base", ...withReason(s, "moderate") };
      extra--;
      changed = true;
    }
  }
  return changed ? out : null;
}

/** La razón de la intensidad cambia con ella; las demás (día, deporte, duración) siguen siendo ciertas. */
function withReason(s: PlannedSession, code: "recovery" | "moderate"): { reasons?: PlanReason[] } {
  if (!s.reasons) return {};
  return { reasons: s.reasons.map((r) => (r.code === "hard" || r.code === "moderate" ? { code } : r)) };
}
