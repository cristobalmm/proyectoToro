import { TodayView } from "@/components/today/TodayView";
import { MOCK_WEEKS } from "@/lib/mock-week";

type Props = {
  searchParams: Promise<{ demo?: string }>;
};

/**
 * Pantalla Hoy — vista previa del diseño (ADR 0007).
 * `?demo=tennis` carga una semana donde manda el tenis.
 * El tema NO se elige a mano: TodayView lo calcula con `dominantSport` de @coach/core.
 */
export default async function Home({ searchParams }: Props) {
  const { demo } = await searchParams;
  const week = demo === "tennis" ? MOCK_WEEKS.tennis : MOCK_WEEKS.swimming;

  return <TodayView week={week} dateLabel="Viernes 4 de diciembre" />;
}
