import type { CSSProperties } from "react";
import type { BullLevels, BullPart } from "@coach/core";

const GOLD = "#f4b942";
const GOLD_EDGE = "#c98f12";
type Pt = readonly [number, number];
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const poly = (...p: Pt[]) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
const mirror = ([x, y]: Pt): Pt => [100 - x, y];

/** Tono de cada faceta: mezcla la tinta del tema con blanco, para que se note el plegado. */
const shade = (white: number) => `color-mix(in srgb, var(--ink) ${100 - white}%, white)`;

/** Las 7 facetas de la cabeza, en el orden en que se ganan (del hocico a la frente). */
const HEAD: { points: string; tone: number }[] = [
  { points: "37,73 63,73 50,89", tone: 0 },
  { points: "35.1,62 50,62 50,73 37,73", tone: 14 },
  { points: "50,62 64.9,62 63,73 50,73", tone: 6 },
  { points: "33.6,53 50,53 50,62 35.1,62", tone: 22 },
  { points: "50,53 66.4,53 64.9,62 50,62", tone: 12 },
  { points: "40,44 50,44 50,55 36,55", tone: 10 },
  { points: "50,44 60,44 64,55 50,55", tone: 0 },
];

const HORN_LEVELS = 6;
const A: Pt = [24, 39]; // borde de arriba, donde nace el cuerno
const B: Pt = [14, 46]; // borde de abajo
const ROOT: Pt[] = [[40, 44], [36, 55]];

const hornTip = (level: number) => lerp([13, 33], [3, 3], level / HORN_LEVELS);

/** Un cuerno: crece con cada nivel y suma un anillo dorado por hito. */
function Horn({ level, right = false }: { level: number; right?: boolean }) {
  const f = right ? mirror : (p: Pt) => p;
  const tip = hornTip(level);
  const lit = level > 0;
  return (
    <g>
      <polygon
        points={poly(f(tip), f(A), f(ROOT[0]!), f(ROOT[1]!), f(B))}
        fill={lit ? shade(right ? 0 : 10) : "var(--ghost)"}
        stroke={lit ? shade(right ? 0 : 10) : "var(--ghost-edge)"}
        strokeWidth={0.6}
        strokeLinejoin="round"
      />
      {Array.from({ length: level }, (_, i) => {
        const from = 0.04 + (i * 0.8) / HORN_LEVELS;
        const to = from + 0.07;
        return <polygon key={i} points={poly(f(lerp(A, tip, from)), f(lerp(A, tip, to)), f(lerp(B, tip, to)), f(lerp(B, tip, from)))} fill={GOLD} />;
      })}
    </g>
  );
}

const LENS = "M37 55 L47 55 L48.5 59 L46 63 L38 63 L36 59 Z";
/** Cencerro: arriba y abajo del cuerpo, que se ensancha 5 por lado. */
const BELL_TOP = 95;
const BELL_BOTTOM = 109;
const BELL_W = 6.5;
const bellHalf = (y: number) => BELL_W + ((y - BELL_TOP) * 5) / (BELL_BOTTOM - BELL_TOP);
const BELL = `M${50 - BELL_W} ${BELL_TOP} H${50 + BELL_W} L${50 + bellHalf(BELL_BOTTOM)} ${BELL_BOTTOM} H${50 - bellHalf(BELL_BOTTOM)} Z`;
const BAND_X = [38.6, 61.4] as const;

/** Pelota de tenis: 6 gajos que se pintan, clavada en la punta del cuerno izquierdo. */
const BALL_R = 8;
const ballCenter = (hornLevel: number): Pt => lerp(hornTip(hornLevel), [19, 42.5], 0.16);
const onCircle = ([x, y]: Pt, r: number, deg: number): Pt => [x + r * Math.cos((deg * Math.PI) / 180), y + r * Math.sin((deg * Math.PI) / 180)];
/** Bufanda: el cuello siempre completo y dos puntas con 3 franjas cada una. */
const SCARF_X = [31, 60] as const;
const SCARF_TOP = 88;
const SCARF_STEP = 7;
/** Barra: un par de discos por nivel, del centro hacia afuera; los de adentro son los más grandes. */
const BAR_Y = 83;
const PLATES = Array.from({ length: 6 }, (_, i) => ({ x: 70 + i * 3.6, h: 23 - i * 2.4 }));

/** Encuadre de cada pieza, para mostrarla sola. */
const CROP: Record<BullPart, string> = {
  horns: "0 0 100 60",
  head: "20 38 60 56",
  goggles: "16 47 68 24",
  headband: "30 38 48 20",
  bell: "34 88 32 27",
  ball: "", // sigue a la punta del cuerno: se calcula al dibujar
  scarf: "24 70 52 43",
  barbell: "2 68 96 30",
};

/**
 * El toro de los logros (UX-3, ADR 0030): el mismo dibujo de BullLogo, por piezas que suben de nivel. Los accesorios de
 * un deporte no se dibujan hasta ganar su primer nivel. Con `only` se ve una sola pieza; `pop` anima las recién ganadas. Decorativo: los niveles
 * van siempre en texto al lado.
 */
export function AchievementBull({ levels, only, pop, className }: { levels: BullLevels; only?: BullPart; pop?: BullPart[]; className?: string }) {
  const show = (p: BullPart) => (only ? only === p : p === "horns" || p === "head" || levels[p] > 0);
  /** Las piezas recién ganadas saltan una vez (`.bull-pop`). */
  const pieceClass = (p: BullPart) => (pop?.includes(p) ? "bull-pop" : undefined);
  const style = {
    "--ghost": "color-mix(in srgb, var(--ink) 9%, white)",
    "--ghost-edge": "color-mix(in srgb, var(--ink) 38%, white)",
  } as CSSProperties;
  // El encuadre parte en la punta de los cuernos: así el toro ocupa todo el alto en cualquier nivel.
  const top = Math.min(hornTip(levels.horns)[1] - 3, 26);
  const bottom = Math.max(levels.bell > 0 ? 114 : 91, levels.scarf > 0 ? 113 : 0, levels.barbell > 0 ? 97 : 0);
  const ball = ballCenter(levels.horns);
  const ballBox = `${ball[0] - BALL_R - 2} ${ball[1] - BALL_R - 2} ${2 * BALL_R + 4} ${2 * BALL_R + 4}`;
  // La pelota sobresale del cuerno: el encuadre crece parejo a ambos lados para que el toro siga centrado.
  const side = levels.ball > 0 ? Math.max(0, BALL_R + 1 - ball[0]) : 0;
  const up = levels.ball > 0 ? Math.min(top, ball[1] - BALL_R - 1) : top;
  const water = 63 - (8 * levels.goggles) / 6;
  const bandW = (BAND_X[1] - BAND_X[0]) / 6;
  return (
    <svg viewBox={only === "ball" ? ballBox : only ? CROP[only] : `${-side} ${up} ${100 + 2 * side} ${bottom - up}`} className={className} style={style} aria-hidden="true">
      {/* La barra va detrás de la cabeza. */}
      {show("barbell") && (
        <g className={pieceClass("barbell")}>
          <rect x={4} y={BAR_Y - 1.3} width={92} height={2.6} rx={1.3} fill="#8b98a3" />
          {[false, true].map((r) => (
            <g key={String(r)} transform={r ? "translate(100 0) scale(-1 1)" : undefined}>
              {PLATES.map((d, i) => (
                <rect
                  key={d.x}
                  x={d.x}
                  y={BAR_Y - d.h / 2}
                  width={3}
                  height={d.h}
                  rx={1}
                  fill={i < levels.barbell ? (i % 2 ? GOLD : "#3f4f5c") : "white"}
                  stroke={i < levels.barbell ? (i % 2 ? GOLD_EDGE : "#2b3842") : "#a9b4bd"}
                  strokeWidth={0.5}
                />
              ))}
            </g>
          ))}
        </g>
      )}
      {show("scarf") && (
        <g className={pieceClass("scarf")}>
          <path d="M33 74 Q50 104 67 74" fill="none" stroke="#1f7a4d" strokeWidth={8} />
          {SCARF_X.map((x, side) =>
            Array.from({ length: 3 }, (_, i) => {
              // De arriba hacia abajo, una franja a cada lado por turno.
              const on = i * 2 + side < levels.scarf;
              return <rect key={`${x}-${i}`} x={x} y={SCARF_TOP + i * SCARF_STEP} width={9} height={SCARF_STEP} fill={on ? (i % 2 ? "#8fd0ab" : "#1f7a4d") : "white"} stroke={on ? "#14593a" : "#9db8aa"} strokeWidth={0.6} />;
            }),
          )}
          {SCARF_X.map((x) => (
            <path key={x} d={`M${x + 1.5} 109 v2.6 M${x + 4.5} 109 v2.6 M${x + 7.5} 109 v2.6`} stroke="#14593a" strokeWidth={1} strokeLinecap="round" />
          ))}
        </g>
      )}
      {show("horns") && (
        <g className={pieceClass("horns")}>
          <Horn level={levels.horns} />
          <Horn level={levels.horns} right />
        </g>
      )}
      {show("head") && (
        <g className={pieceClass("head")}>
          {HEAD.map((h, i) => (
            <polygon
              key={h.points}
              points={h.points}
              fill={i < levels.head ? shade(h.tone) : "var(--ghost)"}
              stroke={i < levels.head ? shade(h.tone) : "var(--ghost-edge)"}
              strokeWidth={0.5}
              strokeLinejoin="round"
            />
          ))}
          <path d="M41 74 L46 74 L44 79 Z M54 74 L59 74 L56 79 Z" fill={levels.head > 0 ? "white" : "var(--ghost-edge)"} />
          {/* Ojos, mientras no haya antiparras */}
          {!only && levels.goggles === 0 && (
            <>
              {/* Cada ojo, según si su faceta (la 4.ª y la 5.ª) ya está encendida */}
              <path d="M38.5 57 L46 59.5 L40 61 Z" fill={levels.head >= 4 ? "white" : "var(--ghost-edge)"} />
              <path d="M61.5 57 L54 59.5 L60 61 Z" fill={levels.head >= 5 ? "white" : "var(--ghost-edge)"} />
            </>
          )}
        </g>
      )}
      {show("ball") && (
        <g className={pieceClass("ball")}>
          <circle cx={ball[0]} cy={ball[1]} r={BALL_R} fill="white" />
          {Array.from({ length: 6 }, (_, i) => {
            if (i >= levels.ball) return null;
            const a = onCircle(ball, BALL_R, i * 60 - 90);
            const b = onCircle(ball, BALL_R, i * 60 - 30);
            return <path key={i} d={`M${ball[0]} ${ball[1]} L${a[0]} ${a[1]} A${BALL_R} ${BALL_R} 0 0 1 ${b[0]} ${b[1]} Z`} fill="#cfe04a" stroke="#cfe04a" strokeWidth={0.3} />;
          })}
          {/* Las dos costuras de la pelota */}
          {[-1, 1].map((s) => {
            const a = onCircle(ball, BALL_R, 90 - s * 38);
            const b = onCircle(ball, BALL_R, -90 + s * 38);
            return <path key={s} d={`M${a[0]} ${a[1]} Q${ball[0] - s * 0.5} ${ball[1]} ${b[0]} ${b[1]}`} fill="none" stroke={levels.ball > 0 ? "#fff" : "#a8b53a"} strokeWidth={1.3} />;
          })}
          <circle cx={ball[0]} cy={ball[1]} r={BALL_R} fill="none" stroke="#8a9a1f" strokeWidth={0.9} />
        </g>
      )}
      {show("goggles") && (
        <g className={pieceClass("goggles")}>
          <path d="M34.3 58 L20 54 M65.7 58 L80 54 M47 58.5 L53 58.5" stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" fill="none" />
          {[false, true].map((r) => (
            <g key={String(r)} transform={r ? "translate(100 0) scale(-1 1)" : undefined}>
              <path d={LENS} fill="white" />
              {/* El lente se llena de agua: los cortes siguen el borde del lente */}
              <path d={lensWater(water)} fill="#2ba3c6" />
              <path d={LENS} fill="none" stroke={GOLD} strokeWidth={1.3} strokeLinejoin="round" />
            </g>
          ))}
        </g>
      )}
      {show("headband") && (
        <g className={pieceClass("headband")}>
          <path d="M61 47 L72 43 L69 48 L74 51 L61 49.5 Z" fill="#c8452f" />
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x={BAND_X[0] + i * bandW} y={45.6} width={bandW} height={5} fill={i < levels.headband ? "#c8452f" : "white"} stroke="#8f2c1b" strokeWidth={0.45} />
          ))}
        </g>
      )}
      {show("bell") && (
        <g className={pieceClass("bell")}>
          {!only && <path d="M34 65 Q35 87 47 93 M66 65 Q65 87 53 93" stroke="#8a5a2b" strokeWidth={2.4} strokeLinecap="round" fill="none" />}
          <path d="M46.5 95 v-3 h7 v3" fill="none" stroke={GOLD_EDGE} strokeWidth={1.8} />
          <circle cx={50} cy={110} r={2.4} fill={GOLD_EDGE} />
          {Array.from({ length: 5 }, (_, i) => {
            // De abajo hacia arriba, como se sube un cerro.
            const step = (BELL_BOTTOM - BELL_TOP) / 5;
            const y1 = BELL_BOTTOM - i * step;
            const y0 = y1 - step;
            return (
              <polygon
                key={i}
                points={poly([50 - bellHalf(y0), y0], [50 + bellHalf(y0), y0], [50 + bellHalf(y1), y1], [50 - bellHalf(y1), y1])}
                fill={i < levels.bell ? (i % 2 ? "#e0a32e" : GOLD) : "white"}
              />
            );
          })}
          <path d={BELL} fill="none" stroke={GOLD_EDGE} strokeWidth={1.2} strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}

/** La parte del lente bajo la línea de agua `y` (55 = lleno, 63 = vacío). */
function lensWater(y: number): string {
  const left = y <= 59 ? 37 - (y - 55) / 4 : 36 + (y - 59) / 2;
  const right = y <= 59 ? 47 + ((y - 55) * 1.5) / 4 : 48.5 - ((y - 59) * 2.5) / 4;
  const middle = y < 59;
  return `M${left} ${y} L${right} ${y} ${middle ? "L48.5 59 " : ""}L46 63 L38 63 ${middle ? "L36 59 " : ""}Z`;
}
