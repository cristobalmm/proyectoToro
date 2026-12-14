# ADR 0019 — Deportes nuevos: fútbol, trekking, gimnasio, trote y peso corporal

**Estado:** Aceptado (9 dic 2026). El dueño aprobó la sección 6 de `docs/research/conocimiento-deportes.md`
(fútbol suave = moderado; gimnasio moderado = 02052; tiempo del trekking obligatorio).

## Contexto
La app tiene dos deportes completos (natación y tenis): catálogo con requisitos, MET con fuentes, tema visual
(fondo, dibujo de progreso, tercera lámina) y "qué trabaja" en la tarjeta (fase 3a-6). El catálogo ya tiene trote y
peso corporal, pero sin tema propio. El dueño pidió (9 dic 2026) fútbol, trekking y gimnasio, cada uno con su fondo,
y un formulario de gimnasio con ejercicio, series, repeticiones y peso.

Decisiones del dueño (9 dic 2026):
- **Gimnasio:** una fila por ejercicio (ejercicio · series × repeticiones · kg). Nombres: lista común + escribir otro;
  los escritos se sugieren la próxima vez.
- **Trekking:** distancia, desnivel y tiempo, "opcionales pero recomendados". Como cada sesión necesita una duración
  para contar el día, el esfuerzo y la energía, el **tiempo sigue siendo obligatorio** y distancia y desnivel son
  opcionales con un texto que invita a anotarlos (a confirmar por el dueño).
- **Trote y peso corporal** entran en esta fase (tema y lámina propios).

## Decisión

### 1. Catálogo y requisitos (migración nueva)
| id | Nombre | Requisitos (para días fuera de casa) |
|---|---|---|
| `football` | Fútbol | cancha de fútbol (`field`) y compañeros (`partner`) |
| `hiking` | Trekking | ninguno (se puede donde estés, si hay cerro) |
| `gym` | Gimnasio | gimnasio (`gym`) |
| `running` | Trote | ninguno (ya existe) |
| `bodyweight` | Peso corporal | ninguno (ya existe) |

El ajuste "Fuera de casa" suma las instalaciones `field` y `gym` a las que ya existen (`pool`, `court`).

### 2. Registro
- `session_logs.distance_m` (ya existe) se usa también en trote y trekking (la app los muestra en km).
- Columna nueva `session_logs.elevation_gain_m` (trekking), opcional, con un límite sano.
- Gimnasio: tabla nueva de ejercicios de un registro (ejercicio, series, repeticiones, kg), con RLS y `GRANT`
  mínimos en la misma migración (ADR 0008). Se escribe solo por una RPC que valida (como `complete_session`).

### 3. Energía (sección 6.1 de la investigación)
- MET por intensidad para fútbol, trekking y gimnasio (filas del *Compendium* [F30–F32], sin modificar).
- Trekking con distancia y desnivel: la pendiente promedio elige la fila de "subir cerros" (conservador: incluye bajadas).
- Trote con distancia: la velocidad elige la fila de "correr" más rápida que no la supere (conservador).
- Todo en `packages/core`, con tests primero.

### 4. Qué trabaja (tarjeta)
Fútbol [F34–F35], trekking [F36–F37], trote [F38]. Gimnasio: por ejercicio, solo los ejercicios con fuente
[F39–F43]; los demás no muestran músculos. Peso corporal: no se dice (no se registran los ejercicios).

### 5. Temas visuales
Cada deporte tiene su fondo (`data-sport`), su dibujo de progreso y su tercera lámina:
fútbol (cancha de pasto que se traza), trekking (cerro con curvas de nivel hasta la cumbre), trote (pista con
carriles), gimnasio (barra que se carga con discos), peso corporal (colchoneta). Los colores cumplen contraste AA.

Decisiones del dueño (10 dic 2026):
- **Dos PR:** 3a = paletas, fondos y dibujos de los cinco, con una tercera lámina común (minutos de la semana por
  intensidad, `sportIntensitySummary`); 3b = láminas propias de trote (ritmo por km) y trekking (**desnivel de la
  semana**: el caminante llega a la cumbre al alcanzar tu promedio a esta altura de la semana). El gimnasio cambia su
  lámina a volumen cuando existan sus datos (pasos 4–5).
- **Pista de trote:** tartán azul oscuro (`#3a4a9c`) con dorsal naranjo, para no confundirse con la arcilla del tenis.
- **Paletas** (contraste AA verificado: tinta, texto secundario, tarjeta, botón y texto sobre el dibujo):
  fútbol pasto `#2f7d3a`; trekking tierra `#c98d4b` y cerro `#5c6b3a`; gimnasio acero `#2b2f36` con discos de colores;
  peso corporal colchoneta `#6b4fa0`. El botón de fútbol es verde claro (`#a6dc84`) y no blanco: el blanco no se
  distinguía del fondo de la página.
- La barra muestra solo discos completos (un disco por lado cada 20%): 99% no se dibuja como barra llena.
- **3b (10 dic 2026):**
  - Trote: ritmo por km (tiempo total / distancia de las últimas 3 salidas con distancia en 56 días, como natación),
    km de la semana y tendencia contra el mes anterior; la pista se completa con tus km promedio (`runPerformance`).
  - Trekking: desnivel de la semana contra tu promedio a esta altura (`hikePerformance`, `sportWeekComparison` con
    medida `elevation`); esta semana, las salidas sin desnivel anotado se cuentan aparte en vez de tomarse como cero.
    En el promedio de semanas anteriores sí cuentan como cero, y la lámina lo dice en sus límites.
  - Distancia válida por deporte: natación sigue con `swimPace`; trote y trekking con `distancePlausible`; los demás
    deportes no suman distancia.
  - Progreso: el dueño eligió **colores del tema con la misma gráfica**. Natación conserva azulejos y corchera; los
    demás temas usan tarjeta blanca, columnas `--done`/`--btn-2` y la meta como línea punteada.

## Consecuencias
- Más deportes significan más filas en `MET_TABLE`, en `SPORT_WORKED` y en los temas; el motor de planes no cambia
  (ya trabaja con cualquier deporte del catálogo y sus requisitos).
- La sección 6 de la investigación es la fuente de todo lo que la app diga de estos deportes.

## Plan de trabajo (pasos chicos, cada uno con su PR)
1. **Este PR:** investigación (sección 6, F30–F43) y este ADR. Revisión del dueño.
2. **Catálogo y energía:** migración (deportes, instalaciones, desnivel), MET y bandas en core, campos de registro
   de trote y trekking, "qué trabaja" en la tarjeta.
3. **Temas:** fondos, dibujos de progreso y terceras láminas de los cinco deportes.
4. **Gimnasio, datos:** migración de ejercicios + RPC; core: volumen y mejor peso por ejercicio, catálogo de
   ejercicios con fuentes.
   Hecho (11 dic 2026; decisiones del dueño: kg opcional = peso corporal, que no suma volumen; pirámides = repetir
   el ejercicio en otra fila; lista común de 15 ejercicios, solo los 6 con fuente F39–F43 dicen qué trabajan):
   `packages/core/src/gym.ts` (`GYM_LIMITS`, `GYM_EXERCISES`, `validateGymRows`, `gymVolume`, `bestWeights`,
   `exerciseSuggestions`, `exerciseWorked`; los nombres se comparan con `routeKey`) y migración `0021`
   (`log_exercises`, `save_log_exercises` y `complete_session(p_exercises)`, para registrar la sesión y sus ejercicios en
   una sola operación). El mejor peso es el kg más alto (en empate, la primera vez); no es una estimación de fuerza
   máxima. Para leer el historial, las filas van ordenadas por (`session_logs.date`, `position`), con la fecha del
   registro y no la de creación.
5. **Gimnasio, pantalla:** formulario por filas, sugerencias de ejercicios, tarjeta.
   **5a (14 dic 2026):** filas opcionales en la misma hoja "Registrar", bajo el tiempo; nombre escrito con
   sugerencias (tus ejercicios, más recientes primero, y después la lista común); "Repetir última fila" para pirámides.
   Qué se manda en `p_exercises` lo decide `exercisesToSend` (`apps/web/src/lib/plan/gym-input.ts`): otro deporte o
   filas no cargadas → nada (la base conserva); con filas → las filas; sin filas → `[]` solo si antes había. Al
   corregir, las filas de la semana se leen completas (`gymWeekBySession`): si la lectura falla o llega al límite, la
   hoja no deja tocarlas; si falta la tabla (0021 sin correr), no hay formulario.
   **5b (14 dic 2026):** core `gym-card.ts`:
   - `gymSessionFact`: volumen; tu última sesión con kg (fecha anterior; si ese día hubo varias, se suman y se dice);
     nuevos mejores pesos solo contra días anteriores. Una sesión del mismo día con igual o más kg bloquea el récord,
     pero nunca es el "antes", porque dentro de un día no sabemos el orden. Con el historial cortado no se afirman
     récords.
   - `gymWeekVolume`: como `sportWeekComparison`, sin promedio si el historial cortado no cubre las 4 semanas.
   - `gymWeekCounts`: sesiones, con volumen, solo peso corporal y sin ejercicios anotados.
   Tarjeta: "Volumen de esta sesión", "Tus pesos" y "Qué trabajaste" (solo ejercicios con fuente). Lámina: kg de
   volumen de la semana frente a tu promedio. Si nunca anotaste ejercicios con kg, sigue en minutos. Un promedio en 0
   no sirve de referencia.
