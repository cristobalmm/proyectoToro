import type { Intensity } from "@coach/core";

/** Nombre y sensación de cada intensidad: los mismos en Inicio, en el detalle, al editar y al registrar. */
export const INTENSITIES: { value: Intensity; label: string; help: string }[] = [
  { value: "easy", label: "Suave", help: "Puedes conversar sin esfuerzo." },
  { value: "moderate", label: "Moderada", help: "Te cuesta un poco conversar." },
  { value: "hard", label: "Exigente", help: "Casi no puedes hablar." },
];

export const intensityInfo = (value: Intensity) => INTENSITIES.find((i) => i.value === value)!;
