/** Una lámina del carrusel de la pantalla Hoy (ADR 0016): lo que la piscina o la cancha muestran. */
export interface MetricSlide {
  key: "consistency" | "effort" | "performance";
  /** Nombre corto de la métrica (para el carrusel y el (i)). */
  name: string;
  /** Cuánto se llena el agua o se traza la cancha (0–1). */
  ratio: number;
  /** Número grande. */
  value: string;
  /** Texto bajo el número. */
  label: string;
  /** Marca de referencia (qué significa llenarla). */
  mark: string;
  /** Descripción completa para lectores de pantalla. */
  description: string;
  /** Contenido del (i): qué es, cómo se calcula y sus límites. */
  info: { what: string; how: string[]; limits: string[] };
}
