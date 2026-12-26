// Tarjetas de propuestas en el chat (3b-2): estado local y cómo se le cuentan al modelo. Sin I/O.
import type { CoachTurn } from "@/lib/coach/messages";
import { isIsoDate } from "@coach/core";
import type { CoachProposal } from "@/lib/coach/proposals";
import { isDayChoice, isFacility } from "@/lib/plan/day-adjust";
import { parseEditRequest } from "@/lib/plan/edit-request";

/** Clave de sessionStorage de la conversación; se borra al cerrar sesión. */
export const COACH_STORE = "coach-chat";

const STATES = ["open", "applying", "applied", "discarded"] as const;

/** Una propuesta y lo que hiciste con ella (solo vive en esta pestaña, como la conversación). */
export type Card = { p: CoachProposal; state: "open" | "applying" | "applied" | "discarded"; error?: string; /** Aplicada, pero falta algo. */ note?: string };
export type Turn = CoachTurn & { cards?: Card[] };

/** Lo leído de sessionStorage puede venir de otra versión o estar alterado: se revisa todo lo que se usa. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FORM_FIELDS = ["duration", "distance", "elevation", "route", "intensity"] as const;

const isForm = (x: unknown): boolean => {
  if (!x || typeof x !== "object") return false;
  const form = x as Record<string, unknown>;
  return FORM_FIELDS.every((k) => typeof form[k] === "string" && (form[k] as string).length <= 200);
};

export const isCard = (c: unknown): c is Card => {
  if (!c || typeof c !== "object") return false;
  const { p, state } = c as Card;
  if (!STATES.includes(state) || !p || typeof p !== "object" || typeof p.title !== "string" || typeof p.detail !== "string") return false;
  if (!isIsoDate(p.date)) return false;
  if (p.kind === "day_context") {
    return isDayChoice(p.choice) && Array.isArray(p.facilities) && p.facilities.every(isFacility) && typeof p.includePrevDay === "boolean";
  }
  if (p.kind === "log_session") {
    return (
      typeof p.sessionId === "string" &&
      UUID.test(p.sessionId) &&
      typeof p.sportId === "string" &&
      p.sportId.length <= 40 &&
      isForm(p.form)
    );
  }
  if (p.kind === "log_extra") {
    const req = parseEditRequest(p.req);
    return typeof p.planId === "string" && UUID.test(p.planId) && isForm(p.form) && req.ok && req.value.kind === "add";
  }
  if (p.kind === "plan_change") {
    // El pedido se revisa con el mismo validador que la hoja de Editar (y `editPlan` lo vuelve a revisar al aplicar).
    return typeof p.planId === "string" && UUID.test(p.planId) && parseEditRequest(p.req).ok;
  }
  return false;
};

/** Una tarjeta guardada: si quedó "aplicando" (se recargó a medias), vuelve a abrirse; aplicarla de nuevo da lo mismo. */
export const restoreCard = (c: Card): Card => ({
  p: c.p,
  state: c.state === "applying" ? "open" : c.state,
  ...(c.state === "applied" && typeof c.note === "string" ? { note: c.note.slice(0, 300) } : {}),
});

/**
 * Lo que se le manda al modelo: el texto, más una nota de qué pasó con cada tarjeta (así sabe si ya la aplicaste).
 * No da ningún permiso: aplicar es siempre una acción aparte que vuelve a validar todo.
 */
export function toModelTurn(t: Turn): CoachTurn {
  if (!t.cards?.length) return { role: t.role, content: t.content };
  const notes = t.cards.map((c) =>
    c.state === "applied"
      ? `[La persona aplicó: ${c.p.title}${c.note ? `. ${c.note}` : ""}]`
      : c.state === "discarded"
        ? `[La persona descartó: ${c.p.title}]`
        : c.state === "applying"
          ? `[Aplicando: ${c.p.title}]`
          : `[Propuesta sin aplicar: ${c.p.title}]`,
  );
  // Las notas van primero: el servidor recorta cada turno largo por el final.
  return { role: t.role, content: [...notes, t.content].join("\n") };
}

