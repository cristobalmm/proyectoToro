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

## Plan
1. **3b-1 (este):** adaptador, ciclo, pestaña "Coach" y solo lectura.
2. **3b-2:** propuestas con "Aplicar": contexto del día (más rearmar la semana), registrar sesiones y cambios al
   plan, siempre validados por el motor.
3. **3b-3:** evaluaciones con casos fijos (`packages/agent/evals/`), que se corren antes de cambiar el prompt o el
   modelo.

## Consecuencias
- Los modelos abiertos son menos capaces que los grandes de pago. Se compensa con contexto preparado, pocas tools y
  validación del motor.
- Si Groq cambia sus límites o retira un modelo, se cambia `COACH.MODELS`. Si cambia el proveedor, se cambia el
  adaptador.
