# Conocimiento por deporte: borrador para revisión

**Estado:** secciones 1–5 revisadas por el dueño el 7 de diciembre de 2026; la sección 6 (deportes nuevos) está
**pendiente de su revisión** (9 de diciembre de 2026). Decisiones al final de cada sección.
**Regla:** cada afirmación que la app muestre debe tener una fuente de esta lista. Lo que no tiene fuente
no se muestra. Fuentes consultadas el 5 de diciembre de 2026.

---

## 1. Cuánto moverse (la meta de la semana)

- **OMS 2020**: los adultos deberían hacer **150–300 min de actividad aeróbica moderada, o 75–150 min de
  vigorosa**, o una combinación equivalente, por semana. También recomienda actividad de fortalecimiento
  muscular regular. Hacer algo es mejor que nada, y más es mejor. [F1]
- **Qué cuenta como moderado o vigoroso** (CDC): la natación recreativa y el tenis de dobles son
  moderados; nadar vueltas y el tenis de singles son vigorosos. [F2]

> **Decisión 1 (resuelta):** los 150 minutos no motivan como meta personal. La app muestra **tres métricas**
> en un carrusel horizontal, cada una con un (i) que explica cómo se calcula (ADR 0016):
> **constancia** (días entrenados vs. días meta, y racha de semanas), **puntos de esfuerzo** (MET × minutos,
> así la intensidad cuenta sola) y **rendimiento por deporte** (ritmo por 100 m, metros por semana y mes).
> La recomendación de la OMS queda como referencia informativa en Progreso.

## 2. Qué trabaja cada deporte

### Natación (crol)
- Los estudios con electromiografía (EMG) del crol miden sobre todo músculos del tren superior: **trapecio
  superior, dorsal ancho, pectoral mayor, deltoides anterior y posterior, tríceps y bíceps**. [F3]
- También hay mediciones en piernas: **recto femoral, bíceps femoral, gastrocnemio y tibial anterior**. [F4]
- Ojo: la misma revisión advierte que la investigación se ha concentrado en los brazos y que falta estudiar
  mejor el aporte de piernas y tronco. [F4] La app no va a decir "la natación trabaja todo el cuerpo por
  igual".
- **Salud**: en una cohorte de 80.306 adultos británicos, nadar se asoció a un riesgo de muerte por cualquier
  causa 28% menor (HR 0,72) y por enfermedad cardiovascular 41% menor (HR 0,59). [F5]

### Tenis
- **Saque**: es una cadena cinética. La fuerza nace en las piernas (**cuádriceps, isquiotibiales, rotadores
  de cadera**) y sube por el tronco hasta el brazo. [F6] En el hombro se activan el **deltoides** y el
  **manguito rotador** (supraespinoso, infraespinoso, redondo menor). [F7]
- **Derecha (forehand)**: la velocidad de la raqueta viene principalmente de la **rotación de pelvis y tronco**
  y de la aducción horizontal y rotación interna del hombro. [F8]
- **Antebrazo**: los extensores de la muñeca predominan en la mayoría de los golpes. [F9]
- **Salud**: en la misma cohorte, los deportes de raqueta se asociaron a un riesgo de muerte por cualquier
  causa 47% menor (HR 0,53) y cardiovascular 56% menor (HR 0,44). [F5]

### Trote
- En esa cohorte, el trote no mostró una asociación significativa una vez ajustados los demás factores. [F5]
  La app no va a afirmar beneficios de mortalidad para el trote basándose en este estudio.

### Advertencia sobre los estudios de salud
Son **asociaciones observacionales**, no prueban que el deporte cause el beneficio (por ejemplo, quienes
juegan tenis pueden tener otros hábitos sanos). La app las presenta como "se asocia con", nunca como
"te va a dar".

## 3. Energía gastada (requiere tu peso)

- **MET**: múltiplo del gasto en reposo; el *Compendium* define 1 MET = 3,5 ml O₂/kg/min. [F10]
- **Fórmula** (estándar ACSM): `kcal/min = MET × 3,5 × peso (kg) / 200`. [F11]
- **Límite honesto**: es una **estimación**. El gasto real en reposo de cada persona suele ser distinto de
  3,5 ml/kg/min. [F12] La app mostrará "≈ 420 kcal (estimado)" y nunca decimales falsos.
- Los valores del *Compendium* 2024 son para adultos de 19–59 años. [F13]

### MET por deporte e intensidad de la app

| App | Natación [F14] | Tenis [F15] | Trote [F16] | Peso corporal [F17] |
|---|---|---|---|---|
| Suave | 5,8 — vueltas, crol lento, recreativo (18240) | 4,5 — dobles (15685) | 6,0 — trote/caminata (12010) | 2,8 — liviano: abdominales, plancha (02024) |
| Moderado | 8,0 — crol a velocidad media, ~46 m/min (18290) | 6,8 — general, esfuerzo moderado (15675) | 7,5 — trote general, ritmo propio (12020) | 3,8 — moderado: flexiones, estocadas (02022) |
| Intenso | 9,8 — vueltas, crol rápido (18230) | 8,0 — competitivo (15676) | 9,3 — ~10 km/h (12050) | 7,5 — vigoroso: burpees, saltos (02020) |

> **Decisión 2 (resuelta):**
> - **Natación**: se registra el tiempo y, opcionalmente, la distancia. Con distancia, el MET sale de la
>   **velocidad** usando las filas de crol del *Compendium* [F14]: hasta 41 m/min → 5,8 (18292, crol lento
>   30–45 yd/min); 41–57 m/min → 8,0 (18290, ~50 yd/min); 57–82 m/min → 10,5 (18280, ~75 yd/min);
>   más de 82 m/min → 14,5 (18294, élite). Cortes: 41 m/min es el límite superior de la fila lenta (45 yd/min);
>   57 m/min es el punto medio entre 50 y 75 yd/min; 82 m/min es el límite inferior de la fila élite (90 yd/min).
>   El ritmo promedio incluye las pausas, así que la estimación queda por debajo (conservadora), y la app lo dice.
>   Sin distancia, se usa la intensidad 1–3 de la tabla de arriba.
> - **Tenis**: intensidad del 1 al 3 → 4,5 / 6,8 / 8,0 (tabla de arriba).
> - El *Compendium* pide no modificar sus valores ni promediar filas [F10]: por eso se usan tramos y no
>   una interpolación.

**Ejemplo** (70 kg, 45 min de natación moderada): 8,0 × 3,5 × 70 / 200 × 45 ≈ **441 kcal (estimado)**.

## 4. Peso y actividad física (lo que la app dirá y no dirá)

- **ACSM 2009**: 150–250 min/semana de actividad moderada **previenen subir de peso**, pero solo dan una
  **baja modesta**; bajas clínicamente significativas se asocian a más de 250 min/semana. [F18]
- Una revisión estima que programas aeróbicos dentro de las recomendaciones dan, en promedio, **~2 kg** de
  baja, con mucha variación entre personas, y que hay muchos beneficios de salud **aunque el peso no cambie**. [F19]
- **IMC**: no distingue músculo de grasa. En 622 atletas hombres, más del 25% salió con sobrepeso u obesidad
  por IMC, pero menos del 4% al medir la grasa con más precisión. [F20] La app puede mostrar el IMC con esa
  advertencia, pero **no lo usará para concluir nada** sobre tu salud.

**Lo que la app dirá**: tu energía estimada por sesión y por semana, y tu peso en el tiempo junto a tus
minutos, si los registras. **Lo que no dirá**: diagnósticos, "peso ideal" ni promesas de bajar de peso.

> **Decisión 3 (resuelta):** recordatorio cada 4 semanas (decisión de producto, no sale de una fuente).
> El peso es opcional; sin él la app funciona completa, sin energía estimada.


## 5. Cómo se arma la semana (motor de planes v2)

> Borrador para revisión del dueño, igual que las secciones anteriores. Cada regla del motor v2 dice
> de dónde sale y cuán fuerte es la evidencia. Donde la evidencia es débil, la regla se presenta como
> criterio práctico y no como ciencia.

### Progresar de a poco: sí. El "10% semanal": no
- La recomendación general es aumentar **de forma gradual** el tiempo, la frecuencia y la intensidad,
  para sostener el hábito y bajar el riesgo de lesión. Para mejorar la condición cardiorrespiratoria
  recomienda **3 a 5 días por semana**. [F21]
- La regla popular de no subir más de 10% por semana **no está respaldada**: en un ensayo aleatorizado
  con 532 corredores principiantes, el grupo que progresó ≤10% semanal tuvo la misma tasa de lesiones
  (20,8%) que el que progresó más rápido (20,3%). [F22] Una revisión de 2022 concluye que la evidencia no
  permite recomendaciones universales de progresión y que el 10% no se justifica. [F23]
- Lo que sí aparece: en ~588 000 sesiones de corredores, una **sesión más de 10% más larga que la más
  larga de los últimos 30 días** se asoció a más lesiones por sobreuso; los cambios semana a semana y el
  cociente agudo:crónico (ACWR) no mostraron una asociación clara. [F24]
- El ACWR, muy usado en apps, tiene críticas metodológicas serias. [F25] **La app no lo usará.**
- **Límite honesto:** casi toda esta evidencia es de **trote**. Para natación y tenis no encontré
  estudios equivalentes; la app aplicará el mismo criterio por sesión como precaución y lo dirá así.

### Recuperación entre sesiones exigentes
- No hay un tiempo de recuperación único: depende de la sesión, del estado físico y de la persona. [F26]
- Como **criterio práctico** (de un texto de entrenamiento, no de un ensayo): ~24 h entre sesiones
  aeróbicas moderadas y ~48 h entre sesiones vigorosas, en personas sanas que ya entrenan. [F27]
- Para fuerza, la ACSM recomienda esperar al menos 48 h antes de volver a entrenar el mismo grupo
  muscular. [F21]

### Cuánto exigente y cuánto suave
- En deportistas de resistencia, la mayor parte del entrenamiento es de **baja intensidad**, con poca
  cantidad de alta intensidad (distribución "piramidal" o "polarizada"). [F28]
- Un metaanálisis de 2024 encontró que la distribución polarizada mejoró más el VO₂ pico en programas
  cortos, pero en intervenciones de más de 12 semanas los distintos modelos mejoraron parecido. [F29]
  Ojo: son estudios con deportistas, no con personas que entrenan 3 veces por semana por salud.

### Qué haría el motor v2 con esto (para revisar)
| Regla | Base | Tipo |
|---|---|---|
| Elegir **N días** (tu meta de frecuencia) entre tus horarios disponibles, lo más separados posible | F21 (gradual, 3–5 días) | Regla |
| **Nunca dos sesiones exigentes en días seguidos** (≥48 h entre ellas) | F27, F21 (fuerza) | Criterio práctico |
| La mayoría de las sesiones suaves o moderadas; **como máximo 1 exigente cada 3 sesiones** | F28, F29 | Criterio práctico |
| **Ninguna sesión >10% más larga que tu sesión más larga de ese deporte en 30 días** | F24 (trote) | Precaución extendida a otros deportes |
| Se elimina el tope de "+10% de carga semanal" como regla de progresión | F22, F23, F24 | Cambio respecto a v1 |
| El **deporte foco** recibe la mayoría de las sesiones y las exigentes; los otros, sesiones de base | Decisión de producto | — |

> **Decisión 4 (pendiente):** ¿Estás de acuerdo con la tabla? En particular: el máximo de 1 exigente
> cada 3 sesiones, y aplicar a natación y tenis el criterio por sesión que viene del trote.

---

## 6. Deportes nuevos: fútbol, trekking, gimnasio, trote y peso corporal (fase de deportes, ADR 0019)

> Fuentes consultadas el 9 de diciembre de 2026. Como en la sección 3, los MET son del *Compendium* 2024 para
> adultos de 19–59 años y no se modifican ni se promedian filas [F10]: se elige la fila que corresponde.

### 6.1 Energía (MET por deporte)

| App | Fútbol [F30] | Trekking [F31] | Gimnasio (pesas) [F32] |
|---|---|---|---|
| Suave | 7,0 — fútbol casual, general (15610) | 3,8 — caminar lento por cerros, sin carga (17081) | 3,5 — pesas, varios ejercicios, 8–15 reps (02054) |
| Moderado | 7,0 — fútbol casual, general (15610) | 5,3 — caminar a ritmo normal por cerros, sin carga (17082) | 5,0 — pesas, sentadilla o peso muerto (02052) |
| Intenso | 9,5 — fútbol competitivo (15605) | 6,0 — trekking a campo traviesa (17080) | 6,0 — pesas vigoroso: powerlifting o fisicoculturismo (02050) |

- **Fútbol:** el *Compendium* tiene solo dos filas de fútbol de campo (casual y competitivo); "suave" y "moderado"
  usan la misma (casual). El *walking football* (15615, 3,5) y el futsal (15195, 7,8) son actividades distintas y no se usan.
- **Gimnasio:** no hay una fila "moderada" general de pesas; la de sentadilla/peso muerto (02052) es la más cercana.
  Es una estimación gruesa: el gasto real depende mucho de los descansos entre series.
- **Trekking con distancia y desnivel:** la pendiente promedio (desnivel ÷ distancia) elige una fila de "subir
  cerros sin carga" [F31]: hasta 5% → 5,3 (17034); más de 5% y hasta 10% → 7,0 (17035); más de 10% y hasta 20% → 8,8
  (17036); más de 20% → 8,5 (17038, pendiente fuerte a paso lento). Las filas del *Compendium* dejan huecos (5–6%,
  10–11%); la app usa la fila siguiente. Un trekking en plano (0%) también usa 5,3. La pendiente promedio incluye las bajadas, así que la estimación queda
  **baja** (conservadora), y la app lo dice. Sin distancia o sin desnivel, se usa la intensidad (tabla de arriba).
- **Trote con distancia:** la velocidad (km/h) elige la fila de "correr a X mph" [F33] **más rápida que no supere tu
  velocidad** (conservador): 6,4 km/h → 6,5 (12028); 6,9 → 7,8 (12029); 8,0 → 8,5 (12030); 8,9 → 9,0 (12045);
  9,7 → 9,3 (12050); 10,8 → 10,5 (12060); 11,3 → 11,0 (12070); 12,1 → 11,8 (12080); 12,9 → 12,0 (12090);
  13,8 → 12,5 (12100); 14,5 → 13,0 (12110); 15,0 → 14,8 (12115); 17,7 → 16,8 (12130); 19,3 → 18,5 (12132);
  20,9 → 19,8 (12134); 22,5 → 23,0 (12135). Bajo 6,4 km/h o sin distancia, se usa la intensidad (sección 3).
  Más de 25 km/h se toma como error de ingreso.
- **Peso corporal:** sin cambios (sección 3, [F17]).

### 6.2 Qué trabaja cada deporte

**Fútbol**
- En el **empeine** (instep) y el **pase con el interior del pie**, un estudio con EMG midió en la pierna que patea
  y en la de apoyo: **iliaco, glúteo mayor, glúteo medio, vasto lateral, vasto medial, isquiotibiales y gastrocnemio**,
  más **aductores de cadera y tibial anterior** en la pierna que patea. [F34]
- El **cuádriceps** (recto femoral, vasto medial y lateral) extiende la rodilla y acelera la pierna antes del
  contacto; el bíceps femoral ayuda a extender la cadera. [F35]
- Límite: son estudios del **pateo**, no de correr y cambiar de dirección durante un partido.

**Trekking (subir cerros)**
- Comparado con caminar en plano, subir exige más a los **extensores de cadera, rodilla y tobillo**: glúteo mayor,
  vasto medial y gemelos/sóleo. [F36]
- Bajar exige más al **cuádriceps** y al tibial anterior. [F37]
- Límite: ambos estudios son de caminar en trotadora con pendiente, no en un cerro real.

**Trote**
- Con EMG en 17 corredores de medio fondo de élite, la actividad del **glúteo mayor, vasto lateral, bíceps femoral,
  gastrocnemio y tibial anterior** aumenta con la velocidad. [F38]

**Gimnasio (depende del ejercicio)** — la app solo muestra músculos de ejercicios con fuente:
- **Press de banca:** pectoral mayor y tríceps (actividad similar), deltoides anterior (menor). [F39]
- **Sentadilla:** el cuádriceps, en especial el vasto medial, es el que más participa. [F40]
- **Peso muerto:** erectores espinales y cuádriceps (más que glúteo mayor e isquiotibiales). [F41]
- **Jalón al pecho y remo sentado:** dorsal ancho, bíceps y trapecio medio/romboides (más en el remo). [F42]
- **Hip thrust (empuje de cadera):** glúteo mayor e isquiotibiales (bíceps femoral). [F43]
- Los demás ejercicios de la lista (y los que escribas tú) no muestran músculos hasta tener una fuente.

**Peso corporal:** depende de los ejercicios (no se registran): la app no dice qué trabajó.

### 6.3 Qué medir de cada uno (lámina de rendimiento)
- **Fútbol:** minutos de la semana por intensidad (como el tenis).
- **Trekking:** km y desnivel de la semana; si anotas ambos, pendiente promedio.
- **Trote:** km de la semana y ritmo (min/km) de tus últimas salidas con distancia.
- **Gimnasio:** volumen de la semana (series × repeticiones × kg) y tu mejor peso por ejercicio. El volumen es una
  medida de carga de entrenamiento, no de fuerza: más volumen no significa más fuerte.
- **Peso corporal:** minutos de la semana por intensidad.

> **Decisión 4 (para revisión del dueño):** los MET de "suave/moderado" del fútbol (iguales), la fila "moderada" del
> gimnasio (02052) y las bandas de pendiente y velocidad de arriba.

## 7. Planificación explicable: por qué cada deporte en cada día (ADR 0021)

> Borrador para revisión del dueño (10 dic 2026). Objetivo de la app: **trazabilidad y motivación para mejorar el
> estado físico**. El motor debe poder decir por qué puso cada sesión, y cada razón debe ser algo que el motor
> realmente hizo, con su fuente o marcada como criterio práctico.

### 7.1 Lo que el motor ya decide hoy (razones que se pueden mostrar sin cambiar nada)
| Decisión | Razón que vería el usuario | Base |
|---|---|---|
| El día | "Está en tus horarios y queda separado de tus otras sesiones" | F21 (3–5 días repartidos) |
| El deporte | "Tu deporte foco" o "Turno de {deporte}: rotan tus otros deportes" | Decisión de producto (ADR 0017) |
| Exigente | "Sesión exigente: como máximo 1 de cada 3, nunca dos seguidas" | F27, F28, F29 (criterio práctico) |
| Suave | "Suave porque ayer fue exigente" | F27 (criterio práctico) |
| Larga | "Tu sesión larga de la semana: un poco más que lo típico" | F21, F24 |
| Duración acotada | "No más de 10% sobre tu sesión más larga de los últimos 30 días" | F24 (trote; precaución en el resto) |
| Fuera de casa | "Ese día estás fuera y no hay {lugar}" | Tu calendario |

### 7.2 Retomar un deporte que llevas tiempo sin hacer
- El VO₂máx baja de forma significativa **entre 2 y 4 semanas** después de dejar de entrenar. [F44]
- En personas que entrenaron hace poco, lo ganado en VO₂máx **se pierde por completo** con pausas de más de
  4 semanas. [F45] Mujika y Padilla llaman "desentrenamiento de corto plazo" a menos de 4 semanas. [F46]
- **Límite honesto:** son estudios de **dejar de entrenar del todo**. Si sigues haciendo otros deportes, parte
  de la condición aeróbica general se mantiene; lo que se pierde es lo específico de ese deporte (técnica, músculos
  que solo ese deporte usa). La app lo dirá así: "para no perder lo ganado en natación", no "estás perdiendo tu
  condición".
- **Propuesta:** si llevas **14 días o más** sin un deporte tuyo, el motor le da uno de los turnos que no son del
  foco esa semana. Razón: "Llevas 16 días sin nadar: retómalo para no perder lo ganado".

### 7.3 Variedad
- En un ensayo aleatorizado con 121 estudiantes inactivos (6 semanas, fuerza 3 veces por semana), el grupo con
  **ejercicios variados** asistió a más sesiones que el que repetía siempre los mismos (≈64% vs 51%). [F47]
- Un estudio exploratorio de 2025 (en casa) apunta en la misma dirección: la variedad se asocia a más motivación
  y disfrute. [F48]
- Lo que **no** se puede decir: que alternar deportes **previene lesiones** en adultos. La evidencia en corredores
  y triatletas es limitada y no muestra una diferencia clara. [F49]
- **Propuesta:** con 2 o más sesiones nuevas y 2 o más deportes, la semana incluye al menos 2 deportes distintos.
  Razón: "Para variar: la variedad ayuda a sostener el hábito".

### 7.4 Equilibrio de músculos
- La OMS recomienda, además de lo aeróbico, actividades de **fortalecimiento de todos los grupos musculares grandes
  al menos 2 días por semana**. [F1]
- Para fuerza, la ACSM recomienda ≥48 h antes de volver a entrenar el **mismo grupo muscular**. [F21]
- Qué carga cada deporte, según §2 y §6.2: natación → sobre todo **tren superior** [F3, F4]; trote, trekking y
  fútbol → sobre todo **piernas** [F34–F38]; tenis → **cuerpo completo** [F6–F8]; gimnasio y peso corporal →
  **fortalecimiento** (los músculos dependen de los ejercicios).
- **Límite honesto:** no encontré estudios que muestren que alternar deportes aeróbicos por zona del cuerpo mejore
  la condición. Evitar la misma zona en días seguidos es un **criterio práctico** que extiende la regla de 48 h de la
  fuerza; la app lo dirá así.
- **Propuesta:**
  1. Si tienes gimnasio o peso corporal entre tus deportes, el motor asegura **1 día de fortalecimiento** por
     semana (decisión del dueño). Razón: "Fuerza 1 día esta semana; la OMS recomienda 2".
  2. Al elegir entre deportes posibles para un día, prefiere uno que **no cargue la misma zona** que el día anterior.
     Razón: "Ayer fueron piernas (trote): hoy tren superior".

### 7.5 Progresión hacia tu meta
- Aumentar **de forma gradual** tiempo, frecuencia e intensidad; para la condición cardiorrespiratoria, **3 a 5
  días por semana**. [F21] El "10% semanal" no está respaldado [F22, F23]; sí el límite por sesión de +10% [F24].
- **Propuesta:** cuando cumples tu meta de días **3 semanas seguidas**, la app **sugiere** (no impone) subir:
  primero la duración típica de tu foco (+5 min, siempre bajo el tope de F24) y, si ya estás en 3 días, pasar a 4
  (hasta 5, el máximo útil según F21). Razón en la sesión: "Subimos 5 min: cumpliste 3 semanas seguidas".

### 7.6 Fútbol con plan B
- Decisión del dueño (10 dic 2026): el fútbol depende de juntar gente, así que el motor nunca lo propone solo:
  propone **"Fútbol o {plan B}"**. El plan B es tu deporte de mayor preferencia que no necesita compañero (si no
  tienes ninguno, el motor no propone fútbol). Al registrar eliges cuál hiciste; cualquiera cuenta para la meta.
  El tenis sigue como hoy.

> **Decisiones del dueño (10 dic 2026):** retomar desde 14 días; con 2 sesiones, 1 del foco + 1 de otro deporte;
> fortalecimiento **1 día** por semana (la OMS recomienda 2: la app lo dice); progresión +5 min y luego +1 día, como
> sugerencia. Detalle en ADR 0021.

---

## 8. Músculos por deporte, qué hacer en cada sesión y cierre de semana (ADR 0039)

> Fuentes consultadas el 25 de diciembre de 2026. Pendiente de revisión del dueño. Amplía §2 y §6.2.

### 8.1 Core (tronco): lo que se puede y no se puede decir
- **Natación:** el core trabaja sobre todo para **estabilizar**. En 15 nadadores a velocidad máxima, el recto abdominal
  promedió ~8% de su máximo (el deltoides, ~28%). [F51] En otro estudio con 15 nadadores, oblicuos y recto abdominal
  subieron al nadar más rápido, y el autor concluye que su papel es más de estabilidad y postura que de giro. [F50]
  La app dice "apoyo", no "trabajaste el core".
- **Tenis:** en el saque, los oblicuos y el recto abdominal sí se activan fuerte (el recto abdominal llegó a ~40% o más
  de su máximo; el oblicuo interno izquierdo, en diestros, fue el más activo). [F52]
- **Trote:** correr activó los erectores lumbares más que un ejercicio de extensión de espalda, pero los oblicuos menos
  que un abdominal. [F54] Cuenta como apoyo.
- **Fútbol y trekking:** no encontré una medición del core que permita afirmarlo: la app no lo nombra.

### 8.2 Grupo principal y de apoyo por deporte
"Principal" = lo que los estudios miden como motor del gesto. "Apoyo" = participa, con menos evidencia o menos carga.

| Deporte | Principal | Apoyo | Cardio | Base |
|---|---|---|---|---|
| Natación | espalda, pecho, hombros, brazos | core, cuádriceps, isquiotibiales, pantorrillas | sí | F3, F4, F50, F51 |
| Tenis | hombros, core, cuádriceps, pantorrillas | brazos (antebrazo), isquiotibiales | sí | F6–F9, F52, F53 |
| Fútbol | cuádriceps, isquiotibiales, glúteos, pantorrillas | — | sí | F34, F35, F75 |
| Trekking | cuádriceps, glúteos, pantorrillas | — | sí | F36, F37, F56 |
| Trote | cuádriceps, isquiotibiales, glúteos, pantorrillas | core | sí | F38, F54 |
| Gimnasio | según los ejercicios anotados | según los ejercicios | no | 8.3 |
| Peso corporal | no se sabe (no se registran los ejercicios) | — | no | — |

Es una **clasificación nuestra** hecha a partir de esos estudios (no viene así en ninguno) y describe el deporte, no mide
tu sesión. En el saque del tenis, después de 3 horas de partido, bajó la actividad de cuádriceps y pantorrillas. [F53]

### 8.3 Ejercicios que antes no tenían fuente
- **Press militar y elevaciones laterales:** deltoides anterior y medio. [F58] **Dominadas:** dorsal ancho (~80% del
  máximo) y bíceps (~44%). [F59] **Extensión de tríceps y fondos:** tríceps. [F60] **Curl:** bíceps y braquiorradial. [F61]
  **Prensa:** vasto medial y lateral, y recto femoral. [F62] **Zancadas:** glúteo mayor (~66%). [F63]
  **Abdominales:** recto abdominal, con activación baja (<20%). [F64]
- Para hacer en casa: **flexiones**, pectoral mayor y tríceps [F65]; **plancha**, recto abdominal y oblicuos [F64];
  **subidas a un escalón**, glúteo mayor. [F63]

### 8.4 Recuperación por zona
- 72 h después de un partido de **fútbol** la fuerza de isquiotibiales seguía más baja y había dolor muscular. [F55]
- Tras 40 min de **caminata en bajada** con mochila, jóvenes no entrenados perdieron ~19% de fuerza de cuádriceps a las
  24 h y no la recuperaron a las 72 h; con una bajada corta una semana antes, la pérdida fue la mitad. [F56]
- Para **fuerza**, ≥48 h antes de repetir el mismo grupo. [F21]
- **Límite honesto:** el partido es de futbolistas y la bajada, muy exigente (−28%). La app usa esto como criterio práctico
  para no proponer fuerza en lo que cargaste el día anterior, no como un reloj de recuperación.

### 8.5 Partes de una sesión
- **Calentar:** mejoró el rendimiento en el 79% de los criterios de 32 estudios. [F66] En la práctica, 5–10 min suaves. [F68]
- **Volver a la calma:** unos 5 min suaves. [F68] **No** está demostrado que evite el dolor muscular ni las lesiones, ni
  que mejore tu próximo día [F67]: la app no lo promete.
- **Intensidad por conversación:** moderada es justo bajo el punto en que cuesta conversar; vigorosa, sobre él. [F73]
- **Natación:** calentamiento, técnica, serie principal (1/3 a 2/3 de la sesión) y vuelta a la calma. [F71]
- **Trote exigente, 10-20-30:** bloques de 5 min (30 s suave, 20 s medio, 10 s rápido, repetido) con 2 min de pausa, 3–4
  bloques. En 7 semanas, 18 corredores ya entrenados mejoraron 48 s en 5 km con la mitad de kilómetros. [F72]
- **Fútbol, FIFA 11+:** trote, fuerza y equilibrio, y carreras (~20 min): ~30% menos lesiones en 6 ensayos (con mucha
  diferencia entre ellos), usado al menos 2 veces por semana. [F69] La app propone una versión corta, sin prometer ese efecto.
- **Tenis:** un calentamiento dinámico dio saques y carreras más rápidos que estirar quieto, en 12 juveniles de élite. [F70]
- **Trekking:** partir lento 5–10 min, ritmo en que puedas conversar y bajar el ritmo al final. [F74]
- **Fuerza:** 2–3 series por ejercicio, todos los grupos grandes al menos 2 veces por semana; no hace falta llegar al
  fallo. [F57] 8–12 repeticiones sirven para la mayoría de los adultos. [F21]
- **Criterio práctico (sin estudio):** cuántas repeticiones caben en tus minutos, el reparto de la clase de tenis y qué
  ejercicios se eligen (los de los grupos que menos trabajaste en 7 días).

### 8.5b Quien recién empieza (ADR 0045)
- **Máquinas o peso libre:** en 36 hombres novatos, 10 semanas con máquinas o con peso libre mejoraron la fuerza sin
  diferencias claras entre grupos. [F76] Los autores señalan que las máquinas piden menos técnica. No se midieron lesiones ni
  se incluyó a mujeres: partir con máquinas es un criterio práctico, no una prueba de que sea más seguro.
- **Progresar de a poco** en minutos, días e intensidad. [F21] Para saber quién debería consultar antes, la ACSM mira tres
  cosas: si ya hace ejercicio, si tiene síntomas o una enfermedad cardiovascular, metabólica o renal, y la intensidad. [F77]
- **Criterio práctico (sin estudio):** 30 min para partir, 4 ejercicios de 2 series, y 8 sesiones en 30 días para salir de
  esta etapa.

### 8.6 Lo que el cierre de semana no dirá
- Que un músculo "creció", que "recuperaste" algo ni cuánto trabajó: solo qué grupos carga lo que registraste.
- Qué músculos fueron si no anotaste ejercicios. En ese caso tampoco dice qué grupos te faltaron.
- "Buena semana" si no cumpliste tu meta de días. Reconoce lo que hiciste y dice cuánto faltó.

---

## Fuentes

- **[F1]** Bull FC et al. *World Health Organization 2020 guidelines on physical activity and sedentary behaviour.* Br J Sports Med 2020;54:1451–1462. https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/
- **[F2]** CDC. *How to Measure Physical Activity Intensity.* https://www.cdc.gov/physicalactivity/basics/measuring/
- **[F3]** Estudio EMG de crol en siete músculos del tren superior. MDPI. https://www.mdpi.com/3524878
- **[F4]** Kwok WY, So BCL, Ng SMS. *Underwater Surface Electromyography for the Evaluation of Muscle Activity during Front Crawl Swimming: A Systematic Review.* J Sports Sci Med 2023;22(1):1–16. https://doi.org/10.52082/jssm.2023.1
- **[F5]** Oja P et al. *Associations of specific types of sports and exercise with all-cause and cardiovascular-disease mortality: a cohort study of 80 306 British adults.* Br J Sports Med 2017;51(10):812–817. https://doi.org/10.1136/bjsports-2016-096822
- **[F6]** *The tennis serve* (revisión de biomecánica y cadena cinética). https://pmc.ncbi.nlm.nih.gov/articles/PMC3445225
- **[F7]** Kibler WB et al. *Muscle activation in coupled scapulohumeral motions in the high performance tennis serve.* Br J Sports Med 2007;41(11):745–749. https://pmc.ncbi.nlm.nih.gov/articles/PMC2465270
- **[F8]** Reid M, Elliott B, Crespo M. *Mechanics and Learning Practices Associated with the Tennis Forehand: A Review.* J Sports Sci Med 2013;12(2):225–231. https://pmc.ncbi.nlm.nih.gov/articles/PMC3761830
- **[F9]** *Electromyographic Assessment of Forearm Muscle Function in Tennis Players With and Without Lateral Epicondylitis.* Liverpool Hope University. https://hira.hope.ac.uk/610/
- **[F10]** Herrmann SD et al. *2024 Adult Compendium of Physical Activities.* J Sport Health Sci 2024;13(1):6–12. https://pmc.ncbi.nlm.nih.gov/articles/PMC10818145/
- **[F11]** ACSM, fórmulas metabólicas: METs a kcal/min = MET × 3,5 × kg / 200. https://www.depts.ttu.edu/ksm/_documents/grad/acsm_comps/6c-23-2013_HFI_Metabolic_Calculations.pdf
- **[F12]** NASM. *Metabolic equivalents.* https://blog.nasm.org/metabolic-equivalents-for-weight-loss
- **[F13]** = F10 (rango de edad 19–59).
- **[F14]** Compendium 2024, actividades acuáticas. https://pacompendium.com/water-activities/
- **[F15]** Compendium 2024, deportes. https://pacompendium.com/sports/
- **[F16]** Compendium 2024, carrera. https://pacompendium.com/running/
- **[F17]** Compendium 2024, ejercicio de acondicionamiento. https://pacompendium.com/conditioning-exercise
- **[F18]** Donnelly JE et al. *ACSM Position Stand: Appropriate physical activity intervention strategies for weight loss and prevention of weight regain for adults.* Med Sci Sports Exerc 2009;41(2):459–471. https://pubmed.ncbi.nlm.nih.gov/19127177/
- **[F19]** *Physical activity and exercise training in the prevention of weight gain, weight loss, weight maintenance and the obesity paradox.* https://pmc.ncbi.nlm.nih.gov/articles/PMC3925973
- **[F20]** Estudio en 622 atletas hombres, European Congress on Obesity 2025. https://www.scimex.org/newsfeed/bmi-is-not-a-good-guide-to-obesity-in-male-athletes
- **[F21]** Garber CE et al. *ACSM Position Stand: Quantity and Quality of Exercise for Developing and Maintaining Cardiorespiratory, Musculoskeletal, and Neuromotor Fitness in Apparently Healthy Adults.* Med Sci Sports Exerc 2011;43(7):1334–1359. https://pubmed.ncbi.nlm.nih.gov/21694556/
- **[F22]** Buist I et al. *No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial.* Am J Sports Med 2008. https://research.rug.nl/en/publications/no-effect-of-a-graded-training-program-on-the-number-of-running-r/
- **[F23]** Revisión sistemática de factores de entrenamiento y lesiones en corredores. J Athl Train 2022;57(7):650. https://pmc.ncbi.nlm.nih.gov/articles/PMC9528699
- **[F24]** Estudio de ~588 000 sesiones de trote registradas con Garmin (picos por sesión vs. semana y ACWR). Br J Sports Med 2025. https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110
- **[F25]** Impellizzeri FM et al. *What Role Do Chronic Workloads Play in the Acute to Chronic Workload Ratio? Time to Dismiss ACWR and Its Underlying Theory.* Sports Med 2021;51:581–592. https://iris.univr.it/handle/11562/1139126
- **[F26]** *The Temporal Relationship Between Exercise, Recovery Processes, and Changes in Performance.* Int J Sports Physiol Perform 2019;14:1015–1021.
- **[F27]** Peterson. Recomendaciones de estímulo-recuperación por tipo de entrenamiento (texto de entrenamiento, 3.ª ed.). https://publications.cedarville.edu/books/peterson_3rd_edition_2nd_print/166/
- **[F28]** Stöggl TL, Sperlich B. *The training intensity distribution among well-trained and elite endurance athletes.* Front Physiol 2015;6:295. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4621419/
- **[F29]** Oliveira PS, Boppre G, Fonseca H. *Comparison of Polarized Versus Other Types of Endurance Training Intensity Distribution on Athletes' Endurance Performance: A Systematic Review with Meta-analysis.* Sports Med 2024. https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428
- **[F30]** Compendium 2024, deportes (fútbol 15605, 15610; walking football 15615; futsal 15195). https://pacompendium.com/sports/
- **[F31]** Compendium 2024, caminata (trekking 17080–17082; subir cerros 17032–17040). https://pacompendium.com/walking/
- **[F32]** Compendium 2024, ejercicio de acondicionamiento (pesas 02050, 02052, 02054). https://pacompendium.com/conditioning-exercise
- **[F33]** Compendium 2024, correr (12028–12135). https://pacompendium.com/running/
- **[F34]** Brophy RH, Backus SI, Pansy BS, Lyman S, Williams RJ. *Lower extremity muscle activation and alignment during the soccer instep and side-foot kicks.* J Orthop Sports Phys Ther 2007;37(5):260–268. https://doi.org/10.2519/jospt.2007.2255
- **[F35]** Zhu J et al. *Time–Frequency Analysis of Muscle Activation Patterns during the Instep Kick in Elite and Amateur Soccer Players.* J Sports Sci Med 2026;25:807–821. https://doi.org/10.52082/jssm.2026.807
- **[F36]** Franz JR, Kram R. *The Effects of Grade and Speed on Leg Muscle Activations during Walking.* Gait Posture 2012;35(1). https://pmc.ncbi.nlm.nih.gov/articles/PMC3262943
- **[F37]** *Gait Stability Characteristics in Able-Bodied Individuals During Self-paced Inclined Treadmill Walking.* JMIR Form Res 2023;7:e42769. https://formative.jmir.org/2023/1/e42769
- **[F38]** Kyröläinen H, Avela J, Komi PV. *Changes in muscle activity with increasing running speed.* J Sports Sci 2005;23(10):1101–1109. https://doi.org/10.1080/02640410400021575
- **[F39]** Stastny P et al. *A systematic review of surface electromyography analyses of the bench press movement task.* PLoS One 2017;12(2):e0171632. https://doi.org/10.1371/journal.pone.0171632
- **[F40]** *Análisis de electromiografía en la sentadilla libre con barra: revisión sistemática* (18 artículos; 2022). Dialnet. https://dialnet.unirioja.es/descarga/articulo/8406702.pdf
- **[F41]** Martín-Fuentes I, Oliva-Lozano JM, Muyor JM. *Electromyographic activity in deadlift exercise and its variants. A systematic review.* PLoS One 2020;15(2):e0229507. https://doi.org/10.1371/journal.pone.0229507
- **[F42]** Lehman GJ, Buchan DD, Lundy A, Myers N, Nalborczyk A. *Variations in muscle activation levels during traditional latissimus dorsi weight training exercises: An experimental study.* Dyn Med 2004;3:4. https://doi.org/10.1186/1476-5918-3-4
- **[F43]** Neto WK et al. *Barbell Hip Thrust, Muscular Activation and Performance: A Systematic Review.* J Sports Sci Med 2019;18(2):198–206. https://pmc.ncbi.nlm.nih.gov/articles/PMC6544005
- **[F44]** Neufer PD. *The effect of detraining and reduced training on the physiological adaptations to aerobic exercise training.* Sports Med 1989;8(5):302–320. https://pubmed.ncbi.nlm.nih.gov/2692122/
- **[F45]** Mujika I, Padilla S. *Cardiorespiratory and metabolic characteristics of detraining in humans.* Med Sci Sports Exerc 2001;33(3):413–421. https://pubmed.ncbi.nlm.nih.gov/11252068/
- **[F46]** Mujika I, Padilla S. *Detraining: loss of training-induced physiological and performance adaptations. Part I: short term insufficient training stimulus.* Sports Med 2000;30(2):79–87. https://pubmed.ncbi.nlm.nih.gov/10966148/
- **[F47]** Sylvester BD et al. *Variety support and exercise adherence behavior: experimental and mediating effects.* J Behav Med 2016;39(2):214–224. https://doi.org/10.1007/s10865-015-9688-4
- **[F48]** *The impact of physical activity variety on physical activity participation* (estudio exploratorio). PLoS One 2025;20(5):e0323195. https://pmc.ncbi.nlm.nih.gov/articles/PMC12112371/
- **[F49]** *An exploratory retrospective study on injury occurrence in triathletes and marathon runners* (revisa la evidencia limitada sobre entrenamiento cruzado y lesiones). Int J Sports Phys Ther 2025. https://ijspt.scholasticahq.com/article/144831
- **[F50]** Andersen JT. *Movement Characteristics of Front Crawl Swimming at Sprint Pace and Middle-Distance Pace: Establishing Demands on the Torso Muscles* (tesis doctoral). University of Sydney, 2019. https://ses.library.usyd.edu.au/handle/2123/20906
- **[F51]** Martens J et al. *Intra-Individual Variability of Surface Electromyography in Front Crawl Swimming.* PLoS One 2015. https://pmc.ncbi.nlm.nih.gov/articles/PMC4682934
- **[F52]** Chow JW, Park SA, Tillman MD. *Lower trunk kinematics and muscle activity during different types of tennis serves.* 2009;1:24. https://pmc.ncbi.nlm.nih.gov/articles/PMC2770553
- **[F53]** Hansen C et al. *How does prolonged tennis playing affect lower limb muscles' activity during first and second tennis serves?* 2024. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11451554/
- **[F54]** *Trunk muscle activation during moderate- and high-intensity running* (resumen). https://pubmed.ncbi.nlm.nih.gov/20029508/
- **[F55]** *Acute and Residual Soccer Match-Related Fatigue: A Systematic Review and Meta-analysis.* Sports Med 2018;48(3):539–583. https://pubmed.ncbi.nlm.nih.gov/29098658/
- **[F56]** Maeo S et al. *Prevention of downhill walking-induced muscle damage by non-damaging downhill walking.* PLoS One 2017;12(3):e0173909. https://pmc.ncbi.nlm.nih.gov/articles/PMC5348007
- **[F57]** Currier BS et al. *ACSM Position Stand: Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults.* Med Sci Sports Exerc 2026;58(4):851–872. https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823
- **[F58]** Campos YAC et al. *Different Shoulder Exercises Affect the Activation of Deltoid Portions in Resistance-Trained Individuals.* J Hum Kinet 2020;75:5–14. https://pmc.ncbi.nlm.nih.gov/articles/PMC7706677
- **[F59]** Snarr RL et al. *Electromyographical Comparison of a Traditional, Suspension Device, and Towel Pull-Up.* J Hum Kinet 2017;58:5–13. https://pmc.ncbi.nlm.nih.gov/articles/PMC5548150
- **[F60]** Boehler B et al. Estudio de ejercicios de tríceps financiado por ACE (15 mujeres). https://acefitness.org/certifiednewsarticle/1562/ace-sponsored-research-best-triceps-exercises/
- **[F61]** Marcolin G et al. *Differences in electromyographic activity of biceps brachii and brachioradialis while performing three variants of curl.* PeerJ 2018;6:e5165. https://pmc.ncbi.nlm.nih.gov/articles/PMC6047503
- **[F62]** Martín-Fuentes I et al. *Evaluation of the Lower Limb Muscles' Electromyographic Activity during the Leg Press Exercise and Its Variants: A Systematic Review.* IJERPH 2020;17(13):4626. https://pmc.ncbi.nlm.nih.gov/articles/PMC7369968
- **[F63]** Krause Neto W et al. *Gluteus Maximus Activation during Common Strength and Hypertrophy Exercises: A Systematic Review.* J Sports Sci Med 2020;19:195–203. https://jssm.org/19-1-195.p_d_f
- **[F64]** Oliva-Lozano JM, Muyor JM. *Core Muscle Activity during Physical Fitness Exercises: A Systematic Review.* IJERPH 2020;17(12):4306. https://pmc.ncbi.nlm.nih.gov/articles/PMC7345922
- **[F65]** Kowalski KL et al. *Shoulder electromyography activity during push-up variations: a scoping review.* Shoulder Elbow 2021;14(3):326–340. https://pmc.ncbi.nlm.nih.gov/articles/PMC9121296
- **[F66]** Fradkin AJ, Zazryn TR, Smoliga JM. *Effects of warming-up on physical performance: a systematic review with meta-analysis.* J Strength Cond Res 2010;24(1):140–148. https://search.pedro.org.au/search-results/record-detail/24982
- **[F67]** Van Hooren B, Peake JM. *Do We Need a Cool-Down After Exercise?* Sports Med 2018;48(7):1575–1595. https://pmc.ncbi.nlm.nih.gov/articles/PMC5999142
- **[F68]** Mayo Clinic. *Aerobic exercise: How to warm up and cool down.* https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/exercise/art-20045517
- **[F69]** Sadigursky D et al. *The FIFA 11+ injury prevention program for soccer players: a systematic review.* BMC Sports Sci Med Rehabil 2017;9:18. https://pmc.ncbi.nlm.nih.gov/articles/PMC5704377
- **[F70]** Ayala F et al. *Acute and Time-Course Effects of Traditional and Dynamic Warm-Up Routines in Young Elite Junior Tennis Players.* PLoS One 2016;11(4):e0152790. https://pmc.ncbi.nlm.nih.gov/articles/PMC4829215
- **[F71]** U.S. Masters Swimming (Heggy T). *How to Write a Swimming Workout*, 2023. https://www.usms.org/fitness-and-training/articles-and-videos/articles/how-to-write-a-swimming-workout
- **[F72]** Gunnarsson TP, Bangsbo J. *The 10-20-30 training concept improves performance and health profile in moderately trained runners.* J Appl Physiol 2012;113(1):16–24. https://pubmed.ncbi.nlm.nih.gov/22556401/
- **[F73]** MacIntosh BR et al. *What Is Moderate to Vigorous Exercise Intensity?* Front Physiol 2021;12:682233. https://pmc.ncbi.nlm.nih.gov/articles/PMC8493117/
- **[F74]** California State Parks. Consejos para caminar en senderos. https://parks.ca.gov/?page_id=24050
- **[F75]** *Acute arm and leg muscle glycogen and metabolite responses to small-sided football games in healthy young men.* https://research.regionh.dk/en/publications/acute-arm-and-leg-muscle-glycogen-and-metabolite-responses-to-sma/
- **[F76]** Aerenhouts D, D'Hondt E. *Using Machines or Free Weights for Resistance Training in Novice Males? A Randomized Parallel Trial.* IJERPH 2020;17(21):7848. https://pmc.ncbi.nlm.nih.gov/articles/PMC7662789
- **[F77]** Riebe D et al. *Updating ACSM's Recommendations for Exercise Preparticipation Health Screening.* Med Sci Sports Exerc 2015;47(11):2473–2479 (resumen). https://digitalcommons.uri.edu/kinesiology_facpubs/180
