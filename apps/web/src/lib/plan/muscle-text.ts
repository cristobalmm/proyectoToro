import type { MuscleGroup } from "@coach/core";

const NAMES: Record<MuscleGroup, string> = {
  chest: "pecho",
  back: "espalda",
  shoulders: "hombros",
  arms: "brazos",
  core: "core",
  glutes: "glúteos",
  quads: "cuádriceps",
  hamstrings: "isquiotibiales",
  calves: "pantorrillas",
};
const LEGS: MuscleGroup[] = ["glutes", "quads", "hamstrings", "calves"];

/** ["a", "b", "c"] → "a, b y c" (o "a, b ni c"). */
export function listEs(items: string[], last: "y" | "ni" = "y"): string {
  if (items.length < 2) return items.join("");
  const tail = items[items.length - 1]!;
  // "y" pasa a "e" antes del sonido i ("glúteos e isquiotibiales").
  const word = last === "y" && /^h?i/i.test(tail) ? "e" : last;
  return `${items.slice(0, -1).join(", ")} ${word} ${tail}`;
}

/** "pecho y brazos"; con 3 o más grupos de piernas: "piernas (glúteos, cuádriceps y pantorrillas)". */
export function musclesText(groups: MuscleGroup[], last: "y" | "ni" = "y"): string {
  const legs = groups.filter((g) => LEGS.includes(g));
  if (legs.length < 3) return listEs(groups.map((g) => NAMES[g]), last);
  const legsText = legs.length === LEGS.length ? "piernas" : `piernas (${listEs(legs.map((g) => NAMES[g]))})`;
  return listEs([...groups.filter((g) => !LEGS.includes(g)).map((g) => NAMES[g]), legsText], last);
}
