// Textos del cierre de semana (ADR 0039). Solo formato: qué pasó lo decide core (weekRecap).
import type { MuscleGroup, RecapSport, WeekRecap } from "@coach/core";
import { weekdayNameEs } from "./dates";
import { listEs, musclesText } from "./muscle-text";
import { formatDuration } from "./post-session-text";

export type RecapView = {
  /** "Cierre de tu semana" o "Tu semana pasada". */
  label: string;
  title: string;
  lead: string;
  days: { day: string; items: string[] }[];
  /** Equilibrio de la semana y qué sigue. */
  balance: string[];
  note: string;
};

const nDays = (n: number) => (n === 1 ? "1 día" : `${n} días`);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function sportLine(s: RecapSport, name: string): string {
  const head = `${name}, ${formatDuration(s.durationMin)}: `;
  if (s.main.length === 0) {
    if (s.sportId === "gym") {
      return s.exercises.length === 0
        ? `${head}fuerza. Sin ejercicios anotados no podemos decir qué músculos trabajaste.`
        : `${head}fuerza (${listEs(s.exercises)}). De esos ejercicios no tenemos estudios que digan qué trabajan.`;
    }
    return `${head}${s.sportId === "bodyweight" ? "fuerza con tu peso. No registramos los ejercicios, así que no decimos qué músculos." : "sumó a tu semana."}`;
  }
  const exercises = s.exercises.length ? `, con ${listEs(s.exercises.map((e) => e.toLocaleLowerCase("es-CL")))}` : "";
  const partial = s.unknown ? " No contamos los ejercicios que no están en nuestra lista." : "";
  const core = s.support.includes("core") ? " El core ayudó a estabilizar." : "";
  return `${head}${s.cardio ? "cardio y " : ""}${musclesText(s.main)}${exercises}.${core}${partial}`;
}

export function recapView(r: WeekRecap, name: (sportId: string) => string, opts: { closed: boolean; /** Grupos que tu guía de fuerza puede tomar como foco (vacío si no haces fuerza). */ guidable: MuscleGroup[]; /** Sesiones de esa semana sin marcar (ADR 0035): no son faltas y el cierre aún puede cambiar. */ unmarked?: number }): RecapView {
  const unmarked = opts.unmarked ?? 0;
  const a = r.activeDays;
  const t = r.targetDays;
  const title = t === null ? `Entrenaste ${nDays(a)}` : r.met ? (a > t ? `Gran semana: ${nDays(a)}, y tu meta era ${t}` : `Buena semana: cumpliste tus ${nDays(t)}`) : unmarked > 0 ? `Llevas ${a} de ${nDays(t)}` : `Entrenaste ${a} de ${nDays(t)}`;

  const mix =
    r.cardioDays > 0 && r.strengthDays > 0
      ? `Combinaste cardio (${nDays(r.cardioDays)}) y fuerza (${nDays(r.strengthDays)}).`
      : r.cardioDays > 0
        ? `Sumaste ${formatDuration(r.minutes)} de cardio.`
        : `Sumaste ${formatDuration(r.minutes)} de entrenamiento.`;
  const open = unmarked === 1 ? "Queda 1 sesión sin marcar: si la hiciste, regístrala y este cierre se actualiza. " : `Quedan ${unmarked} sesiones sin marcar: si las hiciste, regístralas y este cierre se actualiza. `;
  const missing = unmarked > 0 ? open : t !== null && !r.met ? `Te ${t - a === 1 ? "faltó 1 día" : `faltaron ${t - a} días`} para tu meta según lo que registraste. Lo que hiciste cuenta. ` : "";
  // Solo se dice cuando mejora: si bajó, el título ya muestra cómo quedó la semana.
  const more = r.daysVsPrevious !== null && r.daysVsPrevious > 0 ? ` Fue ${nDays(r.daysVsPrevious)} más que la semana anterior.` : "";

  const balance: string[] = [];
  const repeated = r.main.filter((m) => m.days >= 2);
  if (repeated.length > 0) balance.push(`Lo que más se repitió: ${musclesText(repeated.map((m) => m.group))} (2 días o más).`);
  if (r.untouched === null) {
    if (r.days.some((d) => d.sports.some((s) => s.sportId === "gym" && s.exercises.length === 0))) {
      balance.push("Si anotas tus ejercicios del gimnasio, el próximo cierre dirá qué músculos trabajaste.");
    }
  } else if (unmarked === 0) {
    // Con sesiones sin marcar todavía no se puede decir qué grupo faltó.
    const gaps = [...r.supportOnly, ...r.untouched];
    const next = gaps.filter((g) => opts.guidable.includes(g));
    if (gaps.length > 0) {
      balance.push(
        `Sin ser el foco de ninguna sesión: ${musclesText(gaps)}.${next.length > 0 ? ` Tu próxima guía de fuerza considera ${musclesText(next)}.` : ""}`,
      );
    } else balance.push("Todos los grupos musculares grandes tuvieron al menos un día.");
  }

  return {
    label: opts.closed ? "Tu semana pasada" : "Cierre de tu semana",
    title,
    lead: `${missing}${mix}${more}`,
    days: r.days.map((d) => ({ day: cap(weekdayNameEs(d.date)), items: d.sports.map((s) => sportLine(s, name(s.sportId))) })),
    balance,
    note: "Los músculos salen de estudios de cada deporte y de los ejercicios que anotaste: dicen qué cargan, no miden tu sesión.",
  };
}
