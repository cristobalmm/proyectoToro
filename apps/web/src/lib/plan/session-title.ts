/** Título de una sesión en Hoy y en la hoja del día (ADR 0021: fútbol con plan B). Puro, para la vista y el preview. */
export function sessionTitleOf(v: {
  sportId: string;
  sportName: string;
  durationMin: number;
  status: string;
  alt?: { sportId: string; sportName: string; durationMin: number };
  logged?: { sportId?: string; durationMin: number };
}): { title: string; doneSportId: string; planBLine: string | null } {
  const doneSportId = v.status === "done" ? (v.logged?.sportId ?? v.sportId) : v.sportId;
  if (v.status === "done" && v.alt && doneSportId === v.alt.sportId) {
    return { title: `${v.alt.sportName}, ${v.logged?.durationMin ?? v.alt.durationMin} min`, doneSportId, planBLine: "Hiciste el plan B: cuenta igual." };
  }
  return {
    title: `${v.sportName}, ${v.durationMin} min`,
    doneSportId,
    planBLine: v.alt && v.status === "pending" ? `Plan B: ${v.alt.sportName.toLocaleLowerCase("es-CL")}, ${v.alt.durationMin} min` : null,
  };
}
