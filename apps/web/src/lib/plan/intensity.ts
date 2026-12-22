import type { Intensity } from "@coach/core";

/** Nombre y sensación de cada intensidad: los mismos en Hoy, en el detalle y al editar. */
export const INTENSITIES: { value: Intensity; label: string; help: string }[] = [
  { value: "easy", label: "Suave", help: "Puedes conversar sin esfuerzo." },
  { value: "moderate", label: "Moderada", help: "Cuesta, pero es sostenible." },
  { value: "hard", label: "Exigente", help: "Al límite; necesitas recuperarte." },
];

export const intensityInfo = (value: Intensity) => INTENSITIES.find((i) => i.value === value)!;
