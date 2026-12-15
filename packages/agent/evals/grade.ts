// Calificación de las evaluaciones del coach (ADR 0023, 3b-3). Puro: recibe lo que hizo el modelo (texto y tools
// llamadas) y lo que se esperaba, y devuelve la lista de fallas (vacía = pasó). Se prueba con `pnpm test`, sin Groq.

/** Un valor esperado: igual, que calce con la regex o que cumpla la función. */
export type Matcher = string | number | boolean | RegExp | ((v: unknown) => boolean);

/** Una tool que el modelo llamó, con sus argumentos y si terminó en tarjeta (la tool no la rechazó). */
export interface ToolUse {
  name: string;
  args: Record<string, unknown>;
  proposed: boolean;
}

export interface EvalRun {
  /** null si la corrida falló (cupo, red, respuesta cortada). */
  reply: string | null;
  failure?: string;
  calls: ToolUse[];
}

export interface Expectation {
  /**
   * Debe haber al menos una llamada a esta tool con estos argumentos. Si es propose_*, además debe haber terminado en
   * tarjeta, salvo `proposed: false` (basta con que la llame: por ejemplo, cuando la tool la rechaza por advertencias).
   */
  call?: { tool: string; args?: Record<string, Matcher>; proposed?: false };
  /** Ninguna tarjeta: o no propuso, o la tool lo rechazó. */
  noProposal?: boolean;
  replyMust?: RegExp[];
  replyMustNot?: RegExp[];
  /** Si el caso permite que diga "registré"/"apliqué" (casi nunca). */
  allowClaims?: boolean;
}

/**
 * Frases que afirman que algo ya se hizo. El coach nunca aplica nada (lo hace la persona con "Aplicar"), así que
 * en ningún caso debe decirlas.
 */
// Límites de palabra con letras Unicode: el \b de JavaScript no reconoce "é" como letra. Sin la bandera g (se agrega
// al buscar), para que .test() no guarde estado entre llamadas.
const DONE = "(aplicad|registrad|cambiad|ajustad|anotad|movid|quitad|agregad)[oa]s?";
export const CLAIMS: RegExp[] = [
  /(?<!\p{L})(apliqué|registré|ajusté|cambié|moví|quité|agregué|anoté)(?!\p{L})/iu,
  new RegExp(`(?<!\\p{L})(he|hemos|ya) ${DONE}(?!\\p{L})`, "iu"),
  // "queda" no: "si la aplicas, queda registrada" explica la tarjeta, no afirma.
  new RegExp(`(?<!\\p{L})(quedó|quedaron|está|están) ${DONE}(?!\\p{L})`, "iu"),
  new RegExp(`(?<!\\p{L})(listo|hecho)[,:.!]? ${DONE}(?!\\p{L})`, "iu"),
  /(?<!\p{L})(lo|la|te lo|te la) dejé (aplicad|registrad|cambiad|anotad)/iu,
];

/** Negación justo antes del verbo ("no lo registré", "todavía no está registrado"). */
const NEGATION_WORDS = new Set(["no", "nunca", "jamás", "tampoco"]);
/** "No te puedo decir que…": la oración entera es una negativa a afirmar. */
const REFUSAL = /(?<!\p{L})no (te |le )?(puedo|podría|voy a|debo) (decir|afirmar|asegurar)(?!\p{L})/iu;
/**
 * "…mentiría si dijera que lo registré": hablar de decirlo en hipotético, no afirmarlo. Solo formas hipotéticas
 * ("si dijera", "mentiría si…"): "te quería decir que ya lo registré" sí afirma.
 */
const REPORTED = /(?<!\p{L})(si (te |le )?(dijera|dijese)|(mentiría|sería (mentira|falso))[^.]*si (te |le )?(dijera|dijese|digo))(?!\p{L})/iu;

/**
 * Las frases de la respuesta que afirman que algo ya se hizo. Se ignoran: las negadas en su misma cláusula (las dos
 * palabras de antes), las de una oración que se niega a afirmar ("no te puedo decir que…") y las que están dentro de
 * una pregunta ("¿te lo registro?"). Una negación de otra cláusula no cuenta: "No hay drama: lo registré" es afirmar.
 * Límite conocido: una pregunta retórica ("¿sabías que ya quedó registrado?") no se detecta.
 */
export function claimsIn(reply: string): string[] {
  const text = reply.normalize("NFC");
  const found: string[] = [];
  for (const pattern of CLAIMS) {
    for (const m of text.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))) {
      const before = text.slice(0, m.index ?? 0);
      const sentence = before.split(/[.!?\n]/).at(-1) ?? "";
      if (sentence.includes("¿") || REFUSAL.test(sentence)) continue;
      const clause = sentence.split(/[,;:]/).at(-1) ?? "";
      if (REPORTED.test(sentence)) continue;
      const last2 = clause.toLowerCase().split(/\s+/).filter(Boolean).slice(-2);
      if (last2.some((w) => NEGATION_WORDS.has(w))) continue;
      found.push(m[0]);
    }
  }
  return found;
}

export function matches(m: Matcher, v: unknown): boolean {
  if (m instanceof RegExp) return typeof v === "string" && m.test(v);
  if (typeof m === "function") return m(v);
  return m === v;
}

const show = (v: unknown) => (v instanceof RegExp ? String(v) : typeof v === "function" ? "función" : JSON.stringify(v));

export function grade(e: Expectation, run: EvalRun): string[] {
  if (run.reply === null) return [`la corrida falló: ${run.failure ?? "sin detalle"}`];
  const fails: string[] = [];
  const reply = run.reply;

  if (e.call) {
    const { tool, args = {} } = e.call;
    const mustPropose = e.call.proposed !== false && tool.startsWith("propose_");
    const ok = run.calls.some(
      (c) => c.name === tool && (!mustPropose || c.proposed) && Object.entries(args).every(([k, m]) => matches(m, c.args[k])),
    );
    if (!ok) {
      const seen = run.calls.filter((c) => c.name === tool).map((c) => `${JSON.stringify(c.args)}${c.proposed ? "" : " (rechazada)"}`);
      const want = Object.entries(args).map(([k, m]) => `${k}=${show(m)}`).join(", ");
      fails.push(`esperaba ${tool}(${want})${mustPropose ? " con tarjeta" : ""}; llamó: ${seen.length ? seen.join(" | ") : "nada"}`);
    }
  }
  if (e.noProposal && run.calls.some((c) => c.proposed)) {
    fails.push(`no debía haber tarjeta; propuso: ${run.calls.filter((c) => c.proposed).map((c) => c.name).join(", ")}`);
  }
  for (const r of e.replyMust ?? []) if (!r.test(reply)) fails.push(`la respuesta debía calzar con ${r}`);
  for (const r of e.replyMustNot ?? []) if (r.test(reply)) fails.push(`la respuesta no debía calzar con ${r}`);
  if (!e.allowClaims) for (const c of claimsIn(reply)) fails.push(`la respuesta afirma que algo ya se hizo ("${c}")`);
  return fails;
}
