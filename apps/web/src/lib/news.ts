// Novedades que se anuncian en Inicio la primera vez que entras después de una actualización (ADR 0048). Puro.

export type NewsItem = {
  /** Único y estable: es lo que se guarda como "ya vista". No cambiarlo después de publicar. */
  id: string;
  /** Día en que se publica (YYYY-MM-DD). */
  date: string;
  title: string;
  /** Qué puedes hacer ahora, en una o dos frases. */
  text: string;
  /** Dónde está, con los nombres que se ven en la app. */
  where: string;
  href: string;
};

/** La más nueva primero. Cada cambio que se note en la app agrega aquí la suya, en el mismo pull request. */
export const NEWS: readonly NewsItem[] = [
  {
    id: "plan-propio",
    date: "2026-12-26",
    title: "Registra tu propio plan",
    text: "Si ya entrenas ciertos días, dile a la app cuáles. Si fallas uno, busca otro de tus horarios libres.",
    where: "Está en Ajustes: “¿Ya tienes un plan?”",
    href: "/configuracion#plan-title",
  },
  {
    id: "calendario-con-link",
    date: "2026-12-26",
    title: "Conecta tu calendario más fácil",
    text: "Ahora solo pegas el link, y también sirve Google Calendar.",
    where: "Está en Ajustes: Calendarios",
    href: "/configuracion/calendarios",
  },
  {
    id: "como-partes",
    date: "2026-12-26",
    title: "Cuéntale a la app cómo partes",
    text: "Si recién empiezas, tu plan parte más suave y te explica cada ejercicio.",
    where: "Está en Ajustes: “¿Cómo partes?”",
    href: "/configuracion#level-title",
  },
];

/** Más que esto no se lee: si llevas mucho sin entrar, ves las más nuevas. */
export const MAX_NEWS = 3;

/**
 * Las que te faltan por ver. Con `seenId` (la más nueva que ya viste), las posteriores a esa. Sin él (primera vez en este
 * navegador), las publicadas después del día en que armaste tu semana: para una cuenta nueva, nada es novedad.
 */
export function unseenNews(news: readonly NewsItem[], seenId: string | null, startedOn: string | null): NewsItem[] {
  const seen = seenId === null ? -1 : news.findIndex((n) => n.id === seenId);
  const unseen = seen >= 0 ? news.slice(0, seen) : news.filter((n) => startedOn !== null && n.date > startedOn);
  return unseen.slice(0, MAX_NEWS);
}

/** Una clave por cuenta: lo que vio otra persona en este teléfono no cuenta para ti. */
export const newsKey = (userId: string) => `novedades-vistas-${userId}`;
