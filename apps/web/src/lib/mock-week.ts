import type { SessionLog } from "@coach/core";

/**
 * DATOS DE EJEMPLO para la vista previa del diseño.
 * Se reemplazan por datos reales de Supabase en la fase 1, y los mensajes
 * honestos los generará el agente en la fase 3.
 */

export type DayStatus = "done" | "missed" | "planned" | "rest" | "today";

export type MockWeek = {
  weekStart: string;
  goal: number;
  logs: SessionLog[];
  days: { letter: string; status: DayStatus }[];
  today: {
    date: string;
    sportId: string;
    title: string;
    minutes: number;
    intensity: string;
    where: string;
    afterSkip: string;
  };
  honest: { pending: string; done: string; skipped: string };
};

const L = (date: string, sportId: string, durationMin: number): SessionLog => ({
  date,
  sportId,
  durationMin,
  source: "manual",
});

export const MOCK_WEEKS: Record<"swimming" | "tennis", MockWeek> = {
  swimming: {
    weekStart: "2026-11-30",
    goal: 150,
    logs: [L("2026-11-30", "swimming", 42), L("2026-12-03", "swimming", 42)],
    days: [
      { letter: "L", status: "done" },
      { letter: "M", status: "rest" },
      { letter: "M", status: "missed" },
      { letter: "J", status: "done" },
      { letter: "V", status: "today" },
      { letter: "S", status: "planned" },
      { letter: "D", status: "rest" },
    ],
    today: {
      date: "2026-12-04",
      sportId: "tennis",
      title: "Tenis, 60 min",
      minutes: 60,
      intensity: "Moderado",
      where: "18:30, Club de Tenis Chicureo",
      afterSkip: "Lo moví al domingo a las 11:00.",
    },
    honest: {
      pending: "Vas en 84 de 150, poco más de la mitad. Si hoy juegas y el sábado nadas, cumples la meta.",
      done: "Vas en 144 de 150. Te faltan 6 minutos: la natación del sábado cierra la meta.",
      skipped: "Quedas en 84 de 150. Moví el tenis al domingo; si lo juegas, cumples.",
    },
  },
  tennis: {
    weekStart: "2026-11-30",
    goal: 150,
    logs: [L("2026-11-30", "tennis", 60), L("2026-12-02", "swimming", 42)],
    days: [
      { letter: "L", status: "done" },
      { letter: "M", status: "rest" },
      { letter: "M", status: "done" },
      { letter: "J", status: "missed" },
      { letter: "V", status: "today" },
      { letter: "S", status: "rest" },
      { letter: "D", status: "planned" },
    ],
    today: {
      date: "2026-12-04",
      sportId: "tennis",
      title: "Tenis, 60 min",
      minutes: 60,
      intensity: "Moderado",
      where: "19:00, Club de Tenis Chicureo",
      afterSkip: "Lo dejé para la próxima semana.",
    },
    honest: {
      pending: "Vas en 102 de 150. Esta semana manda el tenis: 60 min contra 42 de natación. Con el tenis de hoy llegas a 162.",
      done: "162 de 150: cumpliste la meta y la cancha quedó completa.",
      skipped: "Quedas en 102 de 150. Sin el tenis de hoy, esta semana no alcanza la meta.",
    },
  },
};
