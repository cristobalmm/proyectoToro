// ¿La persona dijo ese número? (ADR 0023). El prompt pide no inventar minutos ni distancias, pero en la tercera
// corrida de `pnpm eval` (14 dic 2026) Qwen copió los minutos del plan ("Ayer jugué la pichanga" → 90 min). Una regla
// en el prompt no basta: las tools de propuesta revisan que la cifra aparezca en lo que escribió la persona.
// Puro y tolerante: entiende cifras, horas ("hora y media", "hora y veinte", "1h20", "1:45"), km y medio, decimales con
// coma y números en palabras. Ignora horas del día ("a las 7") y fechas ("15/12"). Si no encuentra la cifra, la tool
// pide preguntar: lo peor que pasa es una pregunta de más. Vive en el paquete del agente (no en core) porque es una
// barrera contra el modelo, no lógica de entrenamiento.

const UNITS: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
const TENS: Record<string, number> = { veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const TEENS: Record<string, number> = { diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19 };
const UNIT_WORDS = Object.keys(UNITS).join("|");

/** Números en palabras → cifras: "cincuenta y cinco", "veintidós", "setenta", "quince", "una". */
function wordsToDigits(t: string): string {
  return t
    .replace(new RegExp(`\\b(${Object.keys(TENS).join("|")})(?: y (${UNIT_WORDS}))?\\b`, "g"), (_m, ten: string, unit?: string) =>
      String(TENS[ten]! + (unit ? UNITS[unit]! : 0)),
    )
    .replace(new RegExp(`\\bveinti(${UNIT_WORDS})\\b`, "g"), (_m, unit: string) => String(20 + UNITS[unit]!))
    .replace(new RegExp(`\\b(${Object.keys(TEENS).join("|")})\\b`, "g"), (_m, w: string) => String(TEENS[w]))
    .replace(new RegExp(`\\b(${UNIT_WORDS})\\b`, "g"), (_m, w: string) => String(UNITS[w]));
}

/** Un número entero (sin cortar: "1500" nunca calza como "150", ni "5.2" como "5"). */
const NUM = "(?<!\\d|\\d\\.)(\\d+(?:\\.\\d+)?)(?!\\d|\\.\\d)";

/** Minúsculas, sin tildes, miles sin punto ("1.500" → "1500"), coma decimal → punto y números en palabras → cifras. */
function normalize(text: string): string {
  const t = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2")
    .replace(/(\d),(\d)/g, "$1.$2");
  return wordsToDigits(t);
}

/** Lo que no es ni duración ni distancia: horas del día ("a las 7", "a las 7:30") y fechas ("15/12"). */
function withoutClockAndDates(t: string): string {
  return t.replace(/\ba las? \d{1,2}(?::\d{2})?\b/g, " ").replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ");
}

/** Para leer distancias: además, se quitan los tiempos ("1:45", "1h20", "45'", "40 min", "2 horas"). */
function withoutTimes(t: string): string {
  return withoutClockAndDates(t)
    .replace(/\b\d+:\d{2}(?!\d)/g, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:hrs|hr|horas?|h)(?![a-z])(?:\s*(?:y\s*)?\d{1,2})?/g, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:['’]|min|mins|minutos?)/g, " ");
}
/** Todas las duraciones (en minutos) que se pueden leer del texto. */
function minutesIn(text: string): Set<number> {
  const t = withoutClockAndDates(normalize(text));
  const found = new Set<number>();
  const add = (x: number) => Number.isFinite(x) && x > 0 && found.add(Math.round(x));
  // "hora y media", "2 horas y cuarto", "media hora", "cuarto de hora" (con o sin cifra delante).
  for (const m of t.matchAll(/(?:(\d+)\s*)?\bhoras? y media\b/g)) add((Number(m[1] ?? 1) + 0.5) * 60);
  for (const m of t.matchAll(/(?:(\d+)\s*)?\bhoras? y cuarto\b/g)) add((Number(m[1] ?? 1) + 0.25) * 60);
  if (/\bmedia hora\b/.test(t)) add(30);
  if (/\bcuarto de hora\b/.test(t)) add(15);
  // "2 horas y 15", "1h20", "hora y veinte" (sin cifra delante = 1 hora), "1:45", "1:30h".
  for (const m of t.matchAll(/(?:(\d+)\s*)?(?:\bh|\bhr|\bhrs|\bhoras?)\s*y\s*(\d{1,2})(?!\d)/g)) add(Number(m[1] ?? 1) * 60 + Number(m[2]));
  for (const m of t.matchAll(/(\d+)\s*(?:h|hr|hrs|horas?)\s*(\d{1,2})(?!\d)/g)) add(Number(m[1]) * 60 + Number(m[2]));
  for (const m of t.matchAll(/\b(\d{1,2}):(\d{2})(?!\d)/g)) add(Number(m[1]) * 60 + Number(m[2]));
  // "1.5 horas", "2 h", "una hora".
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|horas?)\b/g)) add(Number(m[1]) * 60);
  // Cualquier otro número suelto puede ser minutos ("40 min", "45'", "jugué 45"), salvo si es una distancia.
  for (const m of t.matchAll(new RegExp(`${NUM}(?!\\s*(?:h|hr|hrs|horas?|km|k|kms|kilometros?|m|mt|mts|metros?)\\b)`, "g"))) add(Number(m[1]));
  return found;
}

/** Todas las distancias (en metros) que se pueden leer del texto. */
function metersIn(text: string): Set<number> {
  const t = withoutTimes(normalize(text));
  const found = new Set<number>();
  const add = (x: number) => Number.isFinite(x) && x > 0 && found.add(Math.round(x));
  // "3 km y medio", "km y medio", "medio km".
  for (const m of t.matchAll(/(?:(\d+(?:\.\d+)?)\s*)?(?:km|kms|kilometros?)\s*y\s*medio\b/g)) add((Number(m[1] ?? 1) + 0.5) * 1000);
  if (/\bmedio\s*(?:km|kilometro)\b/.test(t)) add(500);
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:km|k|kms|kilometros?)\b/g)) add(Number(m[1]) * 1000);
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:m|mt|mts|metros?)\b/g)) add(Number(m[1]));
  // Sin unidad: un número grande son metros ("nadé 1500"); uno chico, km ("troté 5 en 30").
  for (const m of t.matchAll(new RegExp(`${NUM}(?!\\s*(?:km|k|kms|kilometros?|m|mt|mts|metros?)\\b)`, "g"))) {
    const n = Number(m[1]);
    add(n >= 100 ? n : n * 1000);
  }
  return found;
}

/** ¿Alguno de los mensajes de la persona dice esa duración? */
export function saidMinutes(userTexts: string[], minutes: number): boolean {
  // Minutos con decimales no salen de una conversación (y la tarjeta mostraría "45.4").
  if (!Number.isInteger(minutes)) return false;
  return userTexts.some((x) => minutesIn(x).has(Math.round(minutes)));
}

/** ¿Alguno de los mensajes de la persona dice esa distancia? (Tolerancia de 1 m por redondeo.) */
export function saidDistanceM(userTexts: string[], meters: number): boolean {
  return userTexts.some((x) => [...metersIn(x)].some((m) => Math.abs(m - meters) <= 1));
}
