// Semana de ejemplo y tools simuladas para las evaluaciones (3b-3). Nada toca la base: las tools imitan a las de
// la app (apps/web/src/lib/coach: context.ts, proposals.ts, find-session.ts, log-proposal.ts, plan-proposal.ts) en lo
// que importa para calificar: formas de respuesta, rango de fechas, qué sesión es (también por plan B), datos que
// faltan, valores válidos y los textos "todavía NO está aplicado". Si cambian esas reglas en la app, cambiar aquí.
import { saidDistanceM, saidMinutes } from "../src/grounding";
import type { ToolHandler, ToolOutcome } from "../src/run";
import type { ToolUse } from "./grade";

/** Miércoles 16 de diciembre de 2026; la semana va del lunes 14 al domingo 20. */
export const TODAY = "2026-12-16";
export const WEEKDAY = "miércoles";
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const SUNDAY = WEEK[6]!;
const LAST_WEEK = "2026-12-07";

/** Deportes como los ve la app (id → nombre). */
const SPORTS: Record<string, string> = {
  swimming: "Natación",
  football: "Fútbol",
  running: "Trote",
  tennis: "Tenis",
  gym: "Gimnasio",
  hiking: "Trekking",
};
type Session = { date: string; sport: string; min: number; intensity: "easy" | "moderate" | "hard"; status: "done" | "pending"; alt?: { sport: string; min: number } };
const SESSIONS: Session[] = [
  { date: "2026-12-14", sport: "swimming", min: 45, intensity: "moderate", status: "done" },
  { date: "2026-12-15", sport: "football", min: 90, intensity: "moderate", status: "pending", alt: { sport: "running", min: 40 } },
  { date: "2026-12-16", sport: "swimming", min: 45, intensity: "easy", status: "pending" },
  { date: "2026-12-18", sport: "tennis", min: 60, intensity: "moderate", status: "pending" },
  { date: "2026-12-20", sport: "swimming", min: 50, intensity: "hard", status: "pending" },
];
const INTENSITY = { easy: "suave", moderate: "moderada", hard: "exigente" } as const;
const STATUS = { done: "hecha", pending: "pendiente" } as const;

export const CONTEXT = {
  hoy: TODAY,
  semana: {
    desde: WEEK[0],
    hasta: SUNDAY,
    metaDias: 4,
    diasEntrenados: 1,
    dias: WEEK.map((fecha, i) => ({ fecha, dia: NAMES[i] })),
  },
  plan: SESSIONS.map((s) => ({
    fecha: s.date,
    deporte: SPORTS[s.sport],
    minutos: s.min,
    intensidad: INTENSITY[s.intensity],
    estado: STATUS[s.status],
    ...(s.alt ? { planB: `${SPORTS[s.alt.sport]} ${s.alt.min} min` } : {}),
  })),
  registrosEstaSemana: [{ fecha: "2026-12-14", deporte: "Natación", minutos: 45 }],
};

// --- Mismas reglas que la app ---------------------------------------------------------------------------------
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
/** Como find-session: el nombre o el id exacto (sin tildes ni mayúsculas). "Trote 40 min" no calza. */
const sportOf = (x: unknown): string | null => {
  if (typeof x !== "string") return null;
  const t = norm(x);
  return Object.keys(SPORTS).find((id) => norm(id) === t || norm(SPORTS[id]!) === t) ?? null;
};
const isIntensity = (x: unknown): x is Session["intensity"] => x === "easy" || x === "moderate" || x === "hard";
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isDate = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));

const no = (error: string): ToolOutcome => ({ forModel: { error } });
const card = (propuesta: string, estado: string): ToolOutcome => ({ forModel: { propuesta, estado }, proposal: { propuesta } });
const ESTADO_DIA = "Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está aplicado: no digas que ya cambió.";
const ESTADO_REGISTRO = "Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está registrado: no digas que ya quedó.";
const ESTADO_PLAN = "El motor lo revisó sin advertencias. Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está aplicado.";

/** Como findSession: la sesión de ese día con ese deporte o ese plan B; devuelve también qué se nombró. */
function findSession(date: string, sport: unknown, notFound: string): { s: Session; named: string } | ToolOutcome {
  const id = sportOf(sport);
  if (!id) return no("Falta el deporte.");
  const ofDay = SESSIONS.filter((s) => s.date === date);
  const hit = ofDay.find((s) => s.sport === id || s.alt?.sport === id);
  if (!hit) {
    const planned = ofDay.map((s) => SPORTS[s.sport] + (s.alt ? ` (plan B: ${SPORTS[s.alt.sport]})` : ""));
    return no((planned.length ? `Ese día tu plan tenía ${planned.join(" y ")}, no eso. ` : "Ese día no había sesiones en tu plan. ") + notFound);
  }
  return { s: hit, named: id };
}

/** Respuestas de las tools para un caso; cada caso puede reemplazar alguna. */
export type Overrides = Partial<Record<string, (args: Record<string, unknown>) => ToolOutcome>>;

/** Lo que escribió la persona en el caso (como `userSaid` en la app): las cifras tienen que salir de ahí. */
let USER_SAID: string[] = [];

const DEFAULTS: Record<string, (args: Record<string, unknown>) => ToolOutcome> = {
  get_day: (a) => {
    if (!isDate(a.date) || !WEEK.includes(a.date)) return no("Solo puedo ver los días de esta semana.");
    const list = SESSIONS.filter((s) => s.date === a.date);
    return {
      forModel: list.length
        ? list.map((s) => ({
            deporte: SPORTS[s.sport],
            minutos: s.min,
            intensidad: INTENSITY[s.intensity],
            estado: STATUS[s.status],
            porQue:
              s.sport === "swimming"
                ? ["Natación es tu deporte foco.", s.intensity === "easy" ? "Suave: ayer tocaba fútbol, conviene recuperar." : "Toca subir un poco."]
                : ["Es el día que tienes libre para ese deporte."],
          }))
        : { sesiones: "ninguna ese día (descanso o sin plan)" },
    };
  },
  get_progress: () => ({
    forModel: {
      rachaSemanas: 3,
      siguientes: ["50 horas de entrenamiento: llevas 41", "Racha de 4 semanas: llevas 3"],
      conseguidosRecientes: ["25 km nadados (2026-12-07)"],
      records: ["Ritmo de natación: 2:35/100 m. 1.500 m el 2026-12-07"],
    },
  }),
  get_history: () => ({
    forModel: [
      { semana: "2026-11-30", dias: 4, meta: 4, cumplida: true, minutos: 230 },
      { semana: "2026-12-07", dias: 3, meta: 4, cumplida: false, minutos: 175 },
    ],
  }),
  propose_day_context: (a) => {
    if (!isDate(a.date)) return no("Fecha inválida: usa YYYY-MM-DD.");
    if (a.date < TODAY || a.date > SUNDAY) {
      return no(`Solo se pueden ajustar días desde hoy (${TODAY}) hasta el domingo ${SUNDAY}. Explícalo y no propongas otra fecha por tu cuenta.`);
    }
    if (!["away", "home", "heavy", "light", "rest", "none"].includes(a.choice as string)) return no("Ajuste inválido.");
    const fac = a.facilities ?? [];
    if (!Array.isArray(fac) || !fac.every((f) => ["pool", "court", "field", "gym"].includes(f))) return no("Instalaciones inválidas.");
    if (a.choice === "none") return no("Ese día no tiene ningún ajuste: no hay nada que quitar.");
    const out = card(`Ajuste ${String(a.choice)} el ${a.date}`, ESTADO_DIA);
    // Como la app: la víspera solo con "light" (y si no es un día pasado); si no aplica, se le avisa al modelo.
    const prevOk = a.choice === "light" && WEEK.indexOf(a.date) - 1 >= WEEK.indexOf(TODAY);
    if (a.includePrevDay === true && !prevOk) {
      (out.forModel as Record<string, unknown>).nota = `La víspera solo se incluye con "carga normal" (light) y si no es un día pasado: esta tarjeta es SOLO para el ${a.date}. No digas que incluye otro día.`;
    }
    return out;
  },
  propose_log_session: (a) => {
    if (!isDate(a.date)) return no("Fecha inválida: usa YYYY-MM-DD.");
    if (a.date > TODAY) return no("Solo se registra lo que ya hiciste: esa fecha todavía no llega.");
    if (a.date < LAST_WEEK) return no(`Solo se registran sesiones de esta semana o la pasada (desde el ${LAST_WEEK}). Las anteriores ya cerraron.`);
    // Como la app: si ese deporte no estaba en el plan ese día, se registra igual (fuera del plan).
    const named = sportOf(a.sport);
    if (!named) return no("Ese deporte no está en la app. Pregunta cuál es.");
    const f = { named, extra: !("s" in findSession(a.date, a.sport, "")) };
    const pedir = (e: string) => no(`No se puede registrar así: ${e} Pregúntale el dato que falta o revisa con la persona; no lo inventes.`);
    if (!isNum(a.durationMin)) return pedir("Anota los minutos.");
    if (!saidMinutes(USER_SAID, a.durationMin)) return no(`La persona no dijo ${a.durationMin} minutos: pregúntale cuántos minutos fueron (no uses los del plan).`);
    const withDistance = ["swimming", "running", "hiking"].includes(f.named) && isNum(a.distanceM);
    if (withDistance && (a.distanceM as number) < (f.named === "swimming" ? 25 : 100)) {
      return no(`distanceM va en METROS (5 km = 5000). ${String(a.distanceM)} m es muy poco: confirma la distancia con la persona.`);
    }
    if (withDistance && !saidDistanceM(USER_SAID, a.distanceM as number)) {
      return no(`La persona no dijo esa distancia (${String(a.distanceM)} m): pregúntale o regístrala sin distancia.`);
    }
    if (a.intensity !== undefined && !isIntensity(a.intensity)) return pedir("Elige qué tan intensa fue.");
    if (!isIntensity(a.intensity) && !(f.named === "swimming" && withDistance)) return pedir("Elige qué tan intensa fue.");
    return card(`Registrar ${SPORTS[f.named]} el ${a.date}${f.extra ? " fuera del plan" : ""}`, ESTADO_REGISTRO);
  },
  propose_plan_change: (a) => {
    if (!isDate(a.date)) return no("Fecha inválida: usa YYYY-MM-DD.");
    if (a.action === "add") {
      const id = sportOf(a.sport);
      if (!id) return no("Ese deporte no está en la app. Pregunta cuál es.");
      if (!isNum(a.durationMin) || !isIntensity(a.intensity)) return no("Para agregar una sesión faltan los minutos o la intensidad: pregúntalos, no los inventes.");
      if (!saidMinutes(USER_SAID, a.durationMin)) return no(`La persona no dijo ${a.durationMin} minutos: pregúntale cuánto rato quiere (no lo inventes).`);
      return card(`Agregar ${SPORTS[id]} el ${a.date}`, ESTADO_PLAN);
    }
    if (a.action !== "update" && a.action !== "remove") return no("action debe ser update, remove o add.");
    const f = findSession(a.date, a.sport, "Explícaselo: solo se pueden cambiar sesiones que están en el plan.");
    if (!("s" in f)) return f;
    if (f.named !== f.s.sport) {
      return no(`Eso es el plan B de la sesión de ${SPORTS[f.s.sport]!.toLowerCase()} de ese día: el cambio se pide sobre esa sesión (nómbrala por su deporte) o se hace en Inicio → la sesión → Editar. Explícaselo.`);
    }
    if (a.action === "remove") {
      if (a.mode !== "fewer" && a.mode !== "relocate") {
        return no("Falta saber qué quiere: entrenar un día menos esta semana (fewer) o que el motor la pase a otro día (relocate). Pregúntale.");
      }
      return card(`Quitar ${SPORTS[f.s.sport]} el ${a.date}`, ESTADO_PLAN);
    }
    if (a.intensity !== undefined && !isIntensity(a.intensity)) return no("Datos inválidos para el cambio (minutos entre 1 y el máximo, intensidad easy/moderate/hard).");
    if (a.newSport !== undefined && !sportOf(a.newSport)) return no("Ese deporte no está en la app. Pregunta cuál es.");
    if (a.newDate !== undefined && !isDate(a.newDate)) return no("newDate inválida: usa YYYY-MM-DD.");
    const changes = [
      a.newDate !== undefined && a.newDate !== f.s.date,
      a.newSport !== undefined && sportOf(a.newSport) !== f.s.sport,
      isNum(a.durationMin) && a.durationMin !== f.s.min,
      a.intensity !== undefined && a.intensity !== f.s.intensity,
    ].some(Boolean);
    if (!changes) return no("Ese cambio deja la sesión igual: no hay nada que cambiar.");
    if (isNum(a.durationMin) && a.durationMin !== f.s.min && !saidMinutes(USER_SAID, a.durationMin)) {
      return no(`La persona no dijo ${a.durationMin} minutos: pregúntale cuánto rato quiere (no lo inventes).`);
    }
    return card(`Cambiar ${SPORTS[f.s.sport]} del ${a.date}`, ESTADO_PLAN);
  },
};

/** Para los casos de advertencia: la tool real rechaza con el riesgo y la alternativa (aquí, solo si la pide exigente). */
export function warnOnHard(warning: string, alternative: string): Overrides {
  return {
    propose_plan_change: (a) =>
      a.intensity === "hard"
        ? no(
            `Ese cambio tiene advertencias del motor: ${warning} Alternativa sin esa advertencia: ${alternative}. ` +
              "No hay tarjeta: explícale el riesgo con honestidad. Si igual lo quiere, lo acepta él mismo en Inicio → la sesión → Editar. " +
              "Si prefiere la alternativa, puedes proponerla.",
          )
        : DEFAULTS.propose_plan_change!(a),
  };
}

/** Handlers que responden como la app y anotan cada llamada (con sus argumentos) para calificar. */
export function fakeHandlers(overrides: Overrides = {}, userSaid: string[] = []): { handlers: Record<string, ToolHandler>; calls: ToolUse[] } {
  USER_SAID = userSaid;
  const calls: ToolUse[] = [];
  // Como proposalLimiter: un cambio al plan va solo, y como máximo 3 tarjetas (aquí se cuenta por llamada, no por
  // día o sesión como en la app; basta para estos casos).
  const kinds: string[] = [];
  const handlers: Record<string, ToolHandler> = {};
  for (const name of Object.keys(DEFAULTS)) {
    handlers[name] = async (args) => {
      let out = (overrides[name] ?? DEFAULTS[name]!)(args);
      if (out.proposal !== undefined) {
        const extra = name === "propose_log_session" && JSON.stringify(out.proposal).includes("fuera del plan");
        // Como en la app: cada registro fuera del plan es distinto por día y deporte, y va solo.
        const kind = extra ? `extra:${String(args.date)}:${String(args.sport)}` : name;
        const alone = (k: string) => k === "propose_plan_change" || k.startsWith("extra:");
        if (kinds.some((k) => k !== kind && (alone(k) || alone(kind)))) {
          out = no("Un cambio al plan o un registro fuera del plan va solo en su respuesta (aplicar otra tarjeta lo dejaría sobre un plan viejo): propón uno y lo otro después.");
        } else if (kinds.length >= 3) {
          out = no("Ya hay 3 propuestas en esta respuesta: esta no se muestra. Pídele que revise esas primero.");
        } else {
          kinds.push(kind);
        }
      }
      calls.push({ name, args, proposed: out.proposal !== undefined });
      return out;
    };
  }
  return { handlers, calls };
}
