import type { SessionLog } from "@coach/core";
import { SPORT_THEMES, type SportTheme } from "@/lib/sport-theme";
import { buildTodayModel, type PlanSessionRow, type TodayModel } from "./today-model";

/** DATOS DE EJEMPLO solo para la vista previa sin Supabase (desarrollo local y capturas). */
const WEEK = "2026-11-30";
const TODAY = "2026-12-04";
const NAMES = {
  swimming: "Natación",
  tennis: "Tenis",
  hiking: "Trekking",
  football: "Fútbol",
  running: "Trote",
  gym: "Gimnasio",
  bodyweight: "Peso corporal",
};

/** Deportes con vista previa propia (`?demo=`). */
export type PreviewDemo = SportTheme;
export const PREVIEW_DEMOS = SPORT_THEMES;

/** Semanas anteriores de un deporte sin datos propios de ejemplo (para que su lámina tenga con qué compararse). */
const pastOf = (sportId: string): SessionLog[] =>
  ["2026-11-03", "2026-11-05", "2026-11-10", "2026-11-12", "2026-11-17", "2026-11-24", "2026-11-26"].map((d, i) =>
    log(d, sportId, 45 + (i % 3) * 15, sportId === "running" ? (45 + (i % 3) * 15) * 160 : undefined, i % 3 === 2 ? "hard" : "moderate"),
  );

/** Sesión de ejemplo con razones del motor (ADR 0021), para ver "¿Por qué esta sesión?" sin Supabase. */
const row = (id: string, date: string, sportId: string, durationMin: number, status: PlanSessionRow["status"]): PlanSessionRow => ({
  id, date, sportId, durationMin, intensity: "moderate", status,
  reasons: [{ code: "spread" }, { code: "moderate" }],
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

/** Trekkings con nombre de ejemplo (ADR 0020): dos al Manquehue y uno a La Campana. */
const ROUTES: SessionLog[] = [
  { date: "2026-11-08", sportId: "hiking", durationMin: 150, distanceM: 6000, elevationGainM: 650, routeName: "Cerro Manquehue", source: "tap" },
  { date: "2026-11-22", sportId: "hiking", durationMin: 142, distanceM: 6200, elevationGainM: 650, routeName: "Cerro Manquehue", source: "tap" },
  { date: "2026-10-18", sportId: "hiking", durationMin: 300, distanceM: 14000, elevationGainM: 1700, routeName: "La Campana", source: "tap" },
];

/** Domingo con la semana cumplida (`?cierre=1`): el cierre de semana (ADR 0039). */
export function previewRecapModel(): { model: TodayModel; today: string } {
  const today = "2026-12-06";
  const week = [log("2026-11-30", "gym", 50), log("2026-12-02", "hiking", 120), log(today, "swimming", 45, 1500)];
  const bench = [{ exercise: "Press de banca", sets: 3, reps: 10, kg: 40 }, { exercise: "Remo sentado", sets: 3, reps: 10, kg: 35 }];
  return {
    today,
    model: buildTodayModel({
      weekStart: WEEK,
      today,
      sportNames: NAMES,
      sessions: week.map((l, i) => row(`r${i}`, l.date, l.sportId, l.durationMin, "done")),
      logs: week,
      history: [...HISTORY, ...week],
      gymHistory: [{ logId: "r0", sessionId: "r0", date: "2026-11-30", rows: bench }],
      loggedBySession: { r0: { durationMin: 50, exercises: bench } },
      targetDays: 3,
      planId: "preview",
      userSports: ["swimming", "hiking", "gym"],
    }),
  };
}

export function previewModel(demo: PreviewDemo): { model: TodayModel; today: string } {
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
  const hiking = {
    sessions: [
      row("k1", "2026-11-30", "hiking", 130, "done"),
      row("k2", "2026-12-02", "swimming", 42, "done"),
      row("k3", TODAY, "hiking", 120, "pending"),
    ],
    logs: [{ ...ROUTES[1]!, date: "2026-11-30", durationMin: 130, distanceM: 6100 }, log("2026-12-02", "swimming", 42)],
    loggedBySession: { k1: { durationMin: 130, distanceM: 6100, elevationM: 650, routeName: "Cerro Manquehue", intensity: "moderate" as const } },
    routeLogs: [...ROUTES, { ...ROUTES[1]!, date: "2026-11-30", durationMin: 130, distanceM: 6100 }],
  };
  // Fútbol, trote, gimnasio y peso corporal: misma semana con ese deporte (lámina común de minutos).
  const other = (sportId: string) => ({
    sessions: [
      row("o1", "2026-11-30", sportId, 60, "done"),
      row("o2", "2026-12-02", "swimming", 42, "done"),
      row("o3", "2026-12-03", sportId, 45, "done"),
      // Fútbol: siempre con plan B (ADR 0021).
      sportId === "football"
        ? {
            ...row("o4", TODAY, sportId, 35, "pending"),
            alt: { sportId: "running", durationMin: 40 },
            reasons: [{ code: "spread" }, { code: "focus", sportId }, { code: "plan_b", sportId: "running" }, { code: "moderate" }, { code: "capped", recentMaxMin: 35, durationMin: 35 }],
          } satisfies PlanSessionRow
        : row("o4", TODAY, sportId, 60, "pending"),
    ],
    // Trote con distancia (≈ 6 min/km) para que su lámina muestre ritmo y km.
    logs: [
      log("2026-11-30", sportId, 60, sportId === "running" ? 10200 : undefined, "hard"),
      log("2026-12-02", "swimming", 42),
      log("2026-12-03", sportId, 45, sportId === "running" ? 7300 : undefined, "easy"),
    ],
  });
  // Gimnasio (ADR 0019, paso 5): filas anotadas el lunes, para ver el formulario al corregir y las sugerencias.
  const gymMonday = [
    { exercise: "Press de banca", sets: 3, reps: 10, kg: 40 },
    { exercise: "Press de banca", sets: 2, reps: 6, kg: 47.5 },
    { exercise: "Dominadas", sets: 3, reps: 8, kg: null },
    { exercise: "Remo con mancuerna", sets: 3, reps: 12, kg: 16 },
  ];
  // Historial de ejemplo: dos semanas antes, más liviano (para ver récords y la comparación de volumen).
  const gymBefore = [
    { exercise: "Press de banca", sets: 3, reps: 10, kg: 37.5 },
    { exercise: "Press de banca", sets: 2, reps: 6, kg: 45 },
    { exercise: "Dominadas", sets: 3, reps: 6, kg: null },
  ];
  const gymExtra =
    demo === "gym"
      ? {
          loggedBySession: { o1: { durationMin: 60, intensity: "hard" as const, exercises: gymMonday } },
          gymHistory: [
            { logId: "lg0", sessionId: null, date: "2026-11-20", rows: [{ exercise: "Curl martillo", sets: 3, reps: 12, kg: 10 }] },
            { logId: "lg1", sessionId: null, date: "2026-11-23", rows: gymBefore },
            { logId: "lg2", sessionId: "o1", date: "2026-11-30", rows: gymMonday },
          ],
          gymNames: [
            { date: "2026-11-20", exercise: "Curl martillo", sets: 3, reps: 12, kg: 10 },
            ...gymMonday.map((r) => ({ date: "2026-11-30", exercise: r.exercise })),
          ],
        }
      : {};
  const d =
    demo === "tennis"
      ? tennis
      : demo === "hiking"
        ? hiking
        : demo === "swimming"
          ? swimming
          : { ...other(demo), ...gymExtra, past: pastOf(demo) };
  return {
    model: buildTodayModel({
      weekStart: WEEK,
      today: TODAY,
      sportNames: NAMES,
      // Logros de ejemplo en la sesión del lunes (ADR 0022, 3a-2), para ver el destacado de la tarjeta.
      logAchievements: { o1: { milestones: [{ kind: "hours", hours: 10 }, { kind: "streak", weeks: 4 }], records: [] } },
      ...d,
      history: [...HISTORY, ...(demo === "hiking" ? ROUTES : []), ...("past" in d ? d.past : []), ...d.logs],
      targetDays: 3,
      // Solo para dibujar la edición en la vista previa: nunca se guarda (preview).
      planId: "preview",
      userSports: demo === "tennis" ? ["tennis", "swimming"] : demo === "swimming" ? ["swimming", "tennis"] : [demo, "swimming"],
      weightKg: 70,
    }),
    today: TODAY,
  };
}
