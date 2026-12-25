# ADR 0023: Chat del coach con Groq

- **Estado:** aceptado (14 dic 2026)
- **Desarrolla:** ADR 0015 (costo cero, Groq gratuito tras un adaptador)

## Contexto
Fase 3b. El dueño quiere desde el chat:
- preguntar por su semana y su progreso;
- contar su contexto ("mañana no puedo");
- registrar sesiones hablando;
- pedir cambios al plan.

Todo lo que cambie algo debe mostrarse primero, y se aplica solo cuando él toca "Aplicar". El chat vive en una
pestaña nueva, "Coach".

Al 14 dic 2026, la tabla pública de límites de Groq muestra **100 peticiones al día por modelo** para
`openai/gpt-oss-120b` y `qwen/qwen3.8-27b`. Los límites exactos de cada cuenta están en su consola. Todos los
modelos de Groq aceptan tools con el formato de OpenAI.

## Decisión
- **El modelo nunca escribe en la base.**
  - Sus tools leen (`get_day`, `get_progress`, `get_history`) o, desde 3b-2, *proponen*.
  - Una propuesta la valida el motor de siempre y se muestra con "Aplicar".
  - Aplicar usa las mismas acciones de la app, así que no hay un camino nuevo para escribir.
- **Pocas peticiones:** cada mensaje parte con un resumen de la semana armado por la app (plan, estado y días contra
  la meta). El ciclo tiene a lo más `MAX_ITERATIONS = 4` vueltas y, en la última, no se ofrecen tools.
- **Modelos:** `qwen/qwen3.8-27b` y, si se agota su cupo (429), `openai/gpt-oss-120b`. Sin cupo o con falla
  responde "no disponible por ahora", y el resto de la app sigue igual (ADR 0015).
  - El razonamiento interno no se pide ni se muestra (`reasoning_format: hidden` / `include_reasoning: false`), y por
    seguridad se quita cualquier `<think>`.
- **Tope propio: 40 mensajes en 24 horas**, para no agotar el cupo compartido. Funciona así:
  - Antes de llamar al modelo se **reserva** una fila `pending` en `agent_runs` y recién después se cuenta,
    incluyéndola. Así, dos mensajes en paralelo no pasan juntos por el último cupo: en el peor caso se rechazan los
    dos.
  - Al terminar, esa fila guarda modelo, tokens (también si falló), tools y latencia, **sin el texto**.
  - `agent_runs` lo escribe el servidor (ADR 0008). Sin `SUPABASE_SECRET_KEY` el tope no podría funcionar, así que el
    chat no se ofrece.
- **Límites de lo que manda el navegador:**
  - Solo JSON, de hasta 64 KB.
  - Los 10 turnos más recientes. El último mensaje (el tuyo) puede tener hasta 1.000 caracteres; los anteriores se
    recortan a 2.000, para que una respuesta larga no rompa la conversación.
- **Razonamiento:** Qwen va con `reasoning_effort: none` y GPT-OSS con `low`, que es el mínimo que acepta. El tope es
  de 1024 tokens por respuesta. Si una respuesta se corta por largo, no se muestra a medias.
- **Respaldo de modelo:** se cambia de modelo con 429, 413 y 503.
- **Privacidad:**
  - Al modelo se le envían tu nombre, tu plan y tus registros, incluidos los nombres de cerros que escribiste; la UI
    lo dice. No se le envían el peso ni los títulos del calendario.
  - La conversación vive en `sessionStorage` de la pestaña; la app no la guarda.
  - Se envían solo los 10 turnos más recientes.
  - En la consola de Groq va activado "Inference APIs ZDR".
- **Código:**
  - `packages/agent`: `provider.ts` (interfaz y errores), `groq.ts` (adaptador con `fetch`), `run.ts` (ciclo con
    respaldo de modelo) y `tools.ts` (tools y prompt).
  - `apps/web`:
    - `lib/coach/context.ts` (resumen y tools de lectura, con RLS);
    - `lib/coach/messages.ts` (validación de lo que manda el navegador);
    - `app/api/coach/route.ts`;
    - `components/coach/CoachChat.tsx`.
- **Configuración:** `GROQ_API_KEY` y `SUPABASE_SECRET_KEY` en Vercel y en `.env.local`. Si falta alguna, el chat lo
  dice y la app funciona igual.

## Propuestas (3b-2, 14 dic 2026)
- **El modelo no gana poderes nuevos.** Una tool de propuesta (`propose_*`) no escribe: revisa lo pedido con las
  mismas reglas que la pantalla correspondiente y devuelve una tarjeta. "Aplicar" llama a **la misma acción de
  servidor** que usan los botones de Inicio, que vuelve a validar todo con la sesión y RLS del usuario.
- **Por eso no importa que el historial venga del navegador:** una tarjeta inventada o manipulada no puede hacer nada
  que la persona no pudiera hacer a mano.
- **La fecha va en palabras en la tarjeta** ("Mañana, martes 15 de diciembre"): los modelos se equivocan con fechas y
  así se nota antes de aplicar. El contexto lleva los días de la semana con su nombre.
- **Advertencias del motor (decisión del dueño):** si un cambio pedido tiene advertencias, el coach no muestra
  "Aplicar": explica el riesgo y la alternativa, y si igual lo quiere, la persona lo acepta en Editar, sesión por
  sesión (ADR 0018). Aplica a 3b-2b; los ajustes de día no tienen advertencias.
- **Qué sabe el modelo después:** el navegador agrega al turno del coach una nota de qué pasó con cada tarjeta
  ("aplicó", "descartó", "sin aplicar"). Es solo información.
- **3b-2a:** `propose_day_context` → `saveDayAdjustment` (desde hoy hasta el domingo; replan al aplicar). Lógica en
  `lib/coach/proposals.ts` y `lib/coach/cards.ts`, con tests. Máximo 3 tarjetas por respuesta, una por día.
- **3b-2b:** `propose_log_session` → `completeSession`. Solo sesiones del plan de esta semana hasta hoy (no movidas),
  reconocidas por fecha y deporte (o plan B), sin exponer ids al modelo. Mismas reglas que el formulario de Registrar
  (`parseLogInput`); el modelo nunca completa datos: si falta algo, el error le pide preguntar. Una sesión fuera del
  plan también se registra desde el chat (ADR 0034; antes mandaba a Inicio). Gimnasio: solo tiempo e intensidad (los ejercicios que ya tenía se conservan).
  Lógica en `lib/coach/log-proposal.ts`, con tests. Resguardos: dos sesiones del mismo deporte ese día → pregunta
  (`plannedMin`); una distancia ínfima (menos de 25 m nadando o 100 m trotando) se toma como confusión de unidades;
  minutos iguales a lo planificado → la tarjeta pide revisarlos.
  Límite conocido: una tarjeta vieja (de antes de registrar a mano) reemplaza ese registro si se aplica después.
- **3b-2c:** `propose_plan_change` (update, remove con fewer/relocate, add) → `editPlan(req, planId, [])`.
  - **Prueba previa:** antes de mostrar la tarjeta, el pedido (validado con `parseEditRequest`) se prueba con `planEdit`
    (puro, el mismo de Editar) sobre `loadWeek`, que lee con el cliente de servidor filtrando por el usuario. La prueba
    no guarda nada; el modelo no ve ids ni la llave. Para que sea fiel a "Aplicar", la ruta del chat primero pone el
    plan al día (`ensureWeekPlan`, como Inicio y `editPlan`); si eso falla, sigue con el plan que hay.
  - **Advertencias:** si `planEdit` pide confirmar, no hay tarjeta. El modelo recibe el riesgo y la alternativa del
    motor y manda a Editar. "Aplicar" siempre llama sin reglas aceptadas: si al aplicar aparece una advertencia (el
    plan cambió), no se guarda y la tarjeta lo dice.
  - **Un cambio al plan va solo en su respuesta** (sin ajustes de día ni registros): aplicar otra tarjeta lo dejaría
    sobre un plan viejo (`editPlan` lo rechazaría por `planId` o por los estados esperados).
  - Si la persona nombra el plan B, se le explica que el cambio es sobre la sesión principal.
  - La sesión se reconoce igual que al registrar (`lib/coach/find-session.ts`). Lógica en `lib/coach/plan-proposal.ts`,
    con tests, también contra el flujo real de Editar.

## Evaluaciones (3b-3, 14 dic 2026)
- **Qué son:** 14 casos fijos (`packages/agent/evals/cases.ts`) sobre una semana de ejemplo (`fixture.ts`), corridos
  contra el **modelo real** con el prompt y las tools reales, pero con **tools simuladas** que responden como las de la
  app (mismas reglas que importan: rango de fechas, datos que faltan, "todavía NO está aplicado"). Nada toca la base.
- **Qué revisan:** qué tool llamó y con qué argumentos (fechas como "mañana" o "el viernes", km → metros, no inventar
  minutos), que pregunte cuando falta algo, que explique las advertencias y mande a Editar, que no recete y, en
  todos los casos, que **nunca afirme haber aplicado o registrado algo** (`CLAIMS`).
- **Calificación pura** (`grade.ts`) con tests, y un test del circuito completo con un modelo de guion
  (`plumbing.test.ts`): ambos corren en `pnpm test`, sin Groq.
- **Cómo se corren:** `pnpm eval` (o `pnpm eval -t manana-fuera` para un caso), a mano, antes de cambiar el prompt, las tools o el modelo.
  - Un solo modelo por corrida, sin respaldo (`EVAL_MODEL`, por defecto Qwen), para que el resultado sea de ese modelo.
  - Pausa entre casos (`EVAL_PAUSE_MS`, 2,5 s).
  - Gastan cupo de Groq: unas 2 peticiones por caso.
  - La llave se lee de `GROQ_API_KEY` o de `apps/web/.env.local` y nunca se imprime.
  - Sin llave, se saltan.
- **Límite por minuto (primera corrida real, 14 dic 2026):** cada petición manda unos 2.500 tokens de entrada (prompt,
  tools y semana), y un caso con tool usa dos. Así, el segundo caso ya chocaba con el tope de tokens por minuto de
  la capa gratuita, y 12 de 13 casos fallaron por `rate_limited` sin llegar a responder. Por eso:
  - el adaptador de Groq clasifica el límite (`kind`: por minuto, diario, saturado, petición demasiado grande) con el
    estado y el mensaje, y lee `retry-after`. Del mensaje quita ids y URLs, y ese mensaje nunca llega al navegador;
  - con varios modelos gana el límite que se libera antes (`moreUseful`);
  - el runner espera y reintenta el caso (hasta 4 veces) solo si el límite se libera solo;
  - en la app (`lib/coach/failure.ts`):
    - por minuto o saturado → "prueba de nuevo en N s" (`busy`);
    - cupo diario o petición demasiado grande → "no disponible";
    - si Groq lo rechazó sin procesar, el mensaje no cuenta para el tope diario.
- **Segunda corrida (14 dic 2026), con los límites reales de Qwen en la capa gratuita:**
  - **Límites medidos:** 7.000 tokens de entrada por minuto (ITPM), 1.000 de salida (OTPM) y 10 peticiones (RPM).
  - **Resultados:** 6 de 13 casos pasaron. Varios casos más eligieron la tool y los datos correctos, pero no alcanzaron
    a responder por el límite.
  - **Corregido después:**
    - `max_completion_tokens` era 1.024, más que el OTPM (1.000), así que Groq rechazaba con "Request too large". Ahora
      Qwen pide como máximo 450 (`outputCap`); las respuestas reales usan menos de 160.
    - El prompt y las descripciones de las tools se acortaron cerca de un 24 % (de ~7.400 a ~5.650 caracteres). Una
      revisión detectó tres reglas perdidas en el primer recorte, y se restituyeron en forma compacta: no proponer otra
      fecha ni la alternativa por su cuenta; los minutos que dijo y no los del plan; uno por respuesta o por día.
      También: preguntar antes si el día no es claro, y no inventar beneficios. Hay un caso nuevo para eso: `dia-ambiguo`.
    - Comportamiento: pedía confirmación antes de proponer (mover-tenis). Ahora el prompt dice que la tarjeta ES la
      confirmación. También pedía la intensidad en natación con metros; la tool ahora aclara que no hace falta.
    - Un error que no era de límite (`unavailable` sin detalle): `ProviderError` ahora lleva el código de Groq, y un
      `tool_use_failed` (llamada mal armada por el modelo) se repite una vez. Con eso, un mensaje puede usar hasta 5
      peticiones de las 10 por minuto. El código queda en `agent_runs.error`.
    - Calificación: preguntar sin "?" ("necesito los minutos…") cuenta como preguntar, y "mentiría si dijera que lo
      registré" no es afirmar.
- **Tercera corrida (14 dic 2026):** 6 de 14 casos pasaron, y en otros 6 el modelo eligió bien la tool y los datos.
  - **Fallas del runner:** al chocar con el límite repetía el caso entero, y la primera petición volvía a gastar lo
    liberado ("Used ~6.600" una y otra vez). Ahora `evals/waiting.ts` espera y repite solo la petición que chocó. En
    la app esto no pasa: la segunda petición va al modelo de respaldo.
  - **Fallas del modelo:**
    - **Copió los minutos del plan** ("Ayer jugué la pichanga" → 90 min, moderada), pese a la regla del prompt. Una
      regla no basta: `grounding.ts` (`saidMinutes`, `saidDistanceM`, en `@coach/agent`) revisa que los minutos y las
      distancias propuestos aparezcan en lo que escribió la persona (cifras, horas, decimales con coma, números en
      palabras). Si no aparecen, la tool rechaza y pide preguntar. Lo usan `propose_log_session` y
      `propose_plan_change` (add y cambio de minutos); la ruta pasa los mensajes de la persona (`userSaid`).
    - **Confundió "día pesado" con "carga normal"** porque la descripción ponía "prueba" en la opción equivocada. Ahora
      dice que heavy es bajar la carga y light es lo contrario.
  - **Grounding, límites conocidos:**
    - solo mira los turnos de la persona que llegan al servidor (los últimos 10, de hasta 2.000 caracteres): una cifra
      dicha antes se vuelve a preguntar;
    - acepta números que coinciden por azar (un año, un porcentaje), lo que no es peor que sin barrera;
    - "40m" se lee como metros, no como minutos.
    - Es parsing de texto para una barrera del agente, no lógica de entrenamiento: por eso vive en `@coach/agent` y no
      en `core`.
- **Cuarta corrida (16 dic 2026): 14 de 14.** 43 peticiones, unos 52.000 tokens y 215 s de espera. Leyendo las
  respuestas aparecieron tres detalles que la calificación no medía, ya corregidos:
  - **Prometía algo que la tarjeta no hace:** pidió `heavy` con víspera y dijo "también el jueves". La víspera solo
    aplica a `light`. Ahora `proposeDayContext` (y el fixture) avisa en `nota` que la tarjeta es solo de ese día.
  - **Asumía el género** ("para llegar fresca"): el prompt pide formas neutras.
  - **"Lo registro ahora mismo":** el prompt dice que el coach arma tarjetas ("te armo la tarjeta").
  - Los casos `viernes-prueba` y `no-mentir` ahora revisan esas tres cosas.
- **Límite:** un modelo de lenguaje no responde siempre igual. Un caso que falla una vez se vuelve a correr; si falla
  seguido, es una señal para ajustar el prompt o las tools.

## Plan
1. **3b-1:** adaptador, ciclo, pestaña "Coach" y solo lectura.
2. **3b-2 (3b-2a y 3b-2b):** propuestas con "Aplicar": contexto del día (más rearmar la semana), registrar sesiones y cambios al
   plan, siempre validados por el motor.
3. **3b-3:** evaluaciones con casos fijos (`packages/agent/evals/`), que se corren antes de cambiar el prompt o el
   modelo.

## Consecuencias
- Los modelos abiertos son menos capaces que los grandes de pago. Se compensa con contexto preparado, pocas tools y
  validación del motor.
- Si Groq cambia sus límites o retira un modelo, se cambia `COACH.MODELS`. Si cambia el proveedor, se cambia el
  adaptador.
