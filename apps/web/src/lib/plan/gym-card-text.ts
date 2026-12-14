// Textos de la tarjeta del gimnasio (ADR 0019, paso 5b). Solo formato: los números salen de core (gymSessionFact).
import type { GymSessionFact } from "@coach/core";
import { longDateEs } from "./dates";

export type GymCardView = {
  /** Volumen y comparación; null si la sesión no tiene ejercicios con kg. */
  volume: { text: string; compare: string | null; note: string } | null;
  /** Nuevos mejores pesos y primeras veces con peso. */
  bests: string[];
  /** Qué trabajaste, solo de los ejercicios con fuente. */
  worked: { title: string; groups: { label: string; muscles: string[] }[]; caveat: string | null; sources: string } | null;
};

const nf = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
const kg = (x: number) => `${nf.format(x)} kg`;
/** "el jueves 3 de diciembre" */
const onDate = (iso: string) => `el ${longDateEs(iso).toLocaleLowerCase("es-CL")}`;

export function gymCardView(f: GymSessionFact, exerciseCount: number): GymCardView {
  const vol = Math.round(f.volume);
  const bodyweight =
    f.bodyweightRows === 0 ? "" : f.bodyweightRows === 1 ? " No incluye 1 fila con tu peso corporal." : ` No incluye ${f.bodyweightRows} filas con tu peso corporal.`;
  let volume: GymCardView["volume"] = null;
  if (vol > 0) {
    let compare: string | null = null;
    if (f.previous) {
      const prev = Math.round(f.previous.volume);
      const diff = vol - prev;
      // "Tu última sesión con kg": la anterior con volumen, aunque fuera otra rutina (la nota lo aclara).
      const when = f.previous.sessions > 1 ? `tus sesiones con kg del ${longDateEs(f.previous.date).toLocaleLowerCase("es-CL")}` : `tu última sesión con kg (${onDate(f.previous.date)}`;
      const close = f.previous.sessions > 1 ? ` (${kg(prev)} entre las ${f.previous.sessions})` : `: ${kg(prev)})`;
      compare =
        diff === 0
          ? `Igual que ${when}${f.previous.sessions > 1 ? ` (${kg(prev)})` : ")"}.`
          : `${kg(Math.abs(diff))} ${diff > 0 ? "más" : "menos"} que ${when}${close}.`;
    }
    volume = {
      text: `${kg(vol)} movidos`,
      compare,
      note: `Series por repeticiones por kg de cada ejercicio, sumados. Es carga de entrenamiento, no fuerza${
        f.previous ? "; si esa vez hiciste otra rutina, la comparación dice poco" : ""
      }.${bodyweight}`,
    };
  }

  const bests = [
    ...f.newBests.map((b) => `Nuevo mejor peso en ${b.exercise.toLocaleLowerCase("es-CL")}: ${kg(b.kg)} (antes ${kg(b.previousKg)}).`),
    ...(f.firstWithWeight.length === 0
      ? []
      : [`Primera vez con peso anotado: ${f.firstWithWeight.join(", ")}. Desde la próxima podrás compararte.`]),
  ];

  const sources = [...new Set(f.worked.map((w) => w.source))];
  const worked: GymCardView["worked"] =
    f.worked.length === 0
      ? null
      : {
          title: "Qué trabajaste",
          groups: f.worked.map((w) => ({ label: w.exercise, muscles: [...w.muscles] })),
          caveat:
            f.worked.length < exerciseCount
              ? "Solo los ejercicios que tienen estudios; de los demás no decimos qué trabajan."
              : null,
          sources: `${sources.length === 1 ? "Fuente" : "Fuentes"}: ${sources.join(", ")} (en la investigación del proyecto).`,
        };

  return { volume, bests, worked };
}
