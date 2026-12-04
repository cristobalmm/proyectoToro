import type { CalendarKind } from "@coach/core";
import { CALENDAR_KINDS, KIND_INFO } from "@/lib/calendar/input";

/** Selector de tipo con la explicación de cada opción (para que se entienda qué hace con el plan). */
export function KindOptions() {
  return (
    <>
      {CALENDAR_KINDS.map((k) => (
        <option key={k} value={k}>
          {KIND_INFO[k].label}
        </option>
      ))}
    </>
  );
}

export function kindHelp(kind: CalendarKind): string {
  return KIND_INFO[kind].help;
}
