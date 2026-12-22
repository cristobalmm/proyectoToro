# ADR 0016 — Tres métricas en vez de "150 minutos"

**Estado:** Aceptado

## Contexto
La meta de 150 minutos semanales viene de la OMS: es una cifra de salud pública, no una meta que motive a
una persona. El dueño del proyecto quiere métricas que se sientan como progreso propio, y que cada una
explique cómo se calcula.

## Decisión
1. **Tres métricas**, en un carrusel horizontal que se desliza con el dedo (con indicador de posición):
   | Métrica | Qué muestra | Cálculo |
   |---|---|---|
   | **Constancia** | Días entrenados de los días meta de la semana, y racha de semanas cumplidas | Días distintos con al menos una sesión hecha |
   | **Puntos de esfuerzo** | Esfuerzo de la semana, comparado con el promedio de tus últimas 4 semanas | Σ MET × minutos de cada sesión |
   | **Rendimiento** | Natación: ritmo por 100 m y metros por semana y mes. Tenis: horas por intensidad | Desde los registros con distancia y tiempo |
2. **Rotación manual, no automática**: el contenido que cambia solo es difícil de leer y obliga a ofrecer una
   forma de pausarlo (WCAG 2.2.2). Deslizar deja el control al usuario.
3. **Cada métrica tiene un (i)** con qué es, cómo se calcula y sus límites, con fuentes cuando corresponde.
4. Los **minutos semanales siguen siendo el parámetro interno del generador de planes** (cuántas sesiones
   poner). Dejan de ser la meta visible. La recomendación de la OMS queda como referencia en Progreso.
5. **MET por sesión** (`docs/research/conocimiento-deportes.md`): natación según velocidad si hay distancia,
   y si no, intensidad 1–3; tenis según intensidad 1–3. Todo el cálculo vive en `packages/core` con tests.

## Consecuencias
- Hay que registrar la intensidad y, en natación, la distancia (las columnas `distance_m` y `rpe` existen
  desde la fase 0; la intensidad necesita una columna nueva).
- Los puntos de esfuerzo no dependen del peso. La energía en kcal sí, y solo aparece si hay peso registrado.

## Criterios de cálculo (revisión de la fase 3a-1)
- **Puntos de esfuerzo**: se comparan con las 4 semanas anteriores **cortadas en el mismo día de la semana**
  (un miércoles se compara contra lunes–miércoles de cada semana anterior). Las semanas en 0 cuentan, pero solo
  desde la primera actividad registrada. El (i) dice cuántas semanas entraron al promedio.
- **Natación**: el ritmo de un conjunto de sesiones es tiempo total / distancia total. El "ritmo reciente" usa
  las últimas 3 sesiones de los últimos 56 días. La **tendencia** solo se muestra con al menos 3 sesiones en
  cada período de 28 días; con menos, es ruido.
- **Constancia**: la racha se calcula con la meta de días **actual**; si la cambias, la racha pasada se vuelve
  a medir con la nueva meta. El (i) lo dice.
- **Guardas** (core y base de datos): duración de 1 a 600 min; nadar más rápido que el récord mundial de 100 m
  (~46 s, ~130 m/min) se trata como error de ingreso; intensidades desconocidas cuentan como moderadas.
- **Base de datos** (migración `0013`): `session_logs.intensity`, `profiles.target_days_per_week` (1–7),
  `height_cm`, `weigh_reminder`, tabla `body_weights` y `complete_session(...)` para registrar una sesión con
  sus detalles.
- **Peso y estatura son datos de salud**: solo los ve su dueño (RLS), se borran con la cuenta y **nunca se envían
  al proveedor de LLM** del agente (ADR 0015). La energía estimada se calcula en el servidor y al agente solo
  le llega el resultado, si hace falta.
- **Escrituras de registros solo por funciones** (ADR 0010): desde la `0013` el usuario ya no puede insertar,
  editar ni borrar `session_logs` directamente; lo hacen `complete_session` y `set_session_status`, que validan.

## Pantalla Hoy (fase 3a-4)
- El carrusel va **dentro** de la piscina o la cancha: cada lámina la llena a su manera (constancia por días,
  esfuerzo y rendimiento contra tu promedio a esta altura de la semana). Si el promedio previo es 0 y ya hiciste
  algo, se llena (lo superaste); sin semanas previas, queda vacía y lo dice.
- El **texto honesto** habla de días (constancia), no de minutos. Usa pasado ("te faltaron") solo el domingo.
- Al registrar, la **constancia** y el texto se recalculan en pantalla al instante con `liveConsistency` (core).
  Esfuerzo y rendimiento se actualizan cuando responde el servidor (un instante después).

## Cuerpo y meta (fase 3a-5)
- Ajustes → "Tu cuerpo y tu meta": meta de días (1–7), estatura opcional, pesos con fecha (no futura, hasta 1 año
  atrás, uno por día: si ya hay uno ese día se reemplaza) y el interruptor del recordatorio. Las reglas viven en
  `packages/core/src/body.ts`; el servidor revalida todo con el "hoy" de la zona del perfil.
- El recordatorio aparece en Hoy si está activado y pasaron **28 días** desde el último peso (o nunca hubo uno).
  "Ahora no" lo oculta **7 días** con una cookie de este dispositivo: es una preferencia de pantalla, no un dato,
  así que no se agregó una columna. La cookie lleva el id del usuario: en un equipo compartido, posponer no
  afecta a otra cuenta. Consecuencia aceptada: posponer en el celular no lo pospone en el computador.
- La estatura y el peso se guardan, pero **todavía no entran en ningún cálculo visible**, y la app lo dice. La energía
  estimada (`energyKcal`) llega en la fase 3a-6.

## Orden de Inicio (22 dic 2026)
Decisión del dueño tras la auditoría de pantallas (UX-2): el carrusel deja de ser lo primero. El orden es sesión de hoy,
por qué cambió el plan (si cambió), días de la semana, carrusel con su frase y, al final, los avisos opcionales
(progresión y pesaje).
- **Por qué:** con el carrusel arriba, la sesión y "Lo hice" quedaban fuera de la primera pantalla del iPhone, y a eso se
  entra cada día. Los avisos empujaban la sesión todavía más abajo.
- **Costo:** el dibujo del deporte ya no es lo primero que se ve; el color del tema sigue en toda la pantalla.
