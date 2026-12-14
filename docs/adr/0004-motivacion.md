# ADR 0004 — Motivación basada en datos reales y conocimiento curado

**Estado:** Aceptado

## Contexto
La motivación es un requisito central: después de cada sesión el usuario quiere saber
qué trabajó, por qué le hace bien y si está progresando.
Hay dos riesgos: que el LLM **invente fisiología** o que **adule** ("¡increíble!") sin base,
lo que con el tiempo resta credibilidad.

## Decisión
La motivación se arma con tres capas, cada una con su responsable:

| Capa | Qué aporta | Quién la produce |
|---|---|---|
| **Datos de progreso** | Ritmo/100 m, tendencia, récords, racha, minutos vs. meta OMS | `core` (determinístico) |
| **Conocimiento del deporte** | Músculos, sistema energético, beneficios según intensidad | Archivos curados en `packages/core/knowledge/` con fuentes |
| **Narrativa** | Unir lo anterior en un mensaje breve, personal y honesto | Agente (LLM) |

### Principio de honestidad estricta (requisito del dueño del producto)
**Honesto primero, motivador después.** La app no intenta quedar bien.

Reglas:
1. Todo mensaje cita al menos **un dato real** del usuario.
2. **Sin elogios vacíos**: prohibido "¡increíble!", "¡excelente trabajo!" si los datos no lo respaldan.
3. **Decir lo que no está funcionando, sin rodeos**. Ejemplo: "Con 1 sesión por semana
   no vas a notar cambios en tu condición física."
4. **Precisión en ambos sentidos**: no exagerar lo bueno **ni lo malo**. Si algo sí aporta
   (ej. salud cardiovascular general frente a no hacer nada), se dice, sin presentarlo como progreso.
5. **No afirmar lo que los datos no permiten** (ver ADR 0005: sin reloj no hay datos de pulso).
6. **El foco motivador está en el camino concreto**, no en el adorno: después de la verdad,
   siempre viene qué cambio concreto produciría resultados.

Ejemplo de tono esperado:
> "Nadaste 1.500 m. Siendo directo: con una sesión semanal no vas a notar cambios en tu condición.
> Lo bueno es que tu ritmo se mantiene en 2:28/100 m, así que la base está.
> Si sumas una segunda sesión de 30 min el jueves, en 4–6 semanas deberías ver bajar ese ritmo."

Las evals del agente (docs/AGENT.md) incluyen casos que fallan si el mensaje adula
o si omite decir que la frecuencia es insuficiente.

### Tarjeta post-sesión (salida estructurada del agente)
```json
{
  "headline": "1.500 m: tu nado más largo del mes",
  "honest_take": "Con 1 sesión por semana mantienes, pero no vas a notar cambios en tu condición",
  "worked": ["dorsales", "hombros", "core", "piernas"],
  "why_it_matters": "…",
  "progress": "Tu ritmo bajó de 2:31 a 2:24 /100 m en 4 semanas",
  "next_step": "Una segunda sesión corta el jueves te acerca a la meta semanal"
}
```
La UI dibuja la tarjeta; el texto libre se limita a pocas frases por campo.

### Logros
Los logros son **determinísticos**, calculados en `core` (primer 2.000 m, 4 semanas seguidas
cumpliendo, nuevo récord de ritmo, 1.000 minutos acumulados). El agente solo los celebra.
> Actualizado por el ADR 0022: los logros se calculan siempre desde el historial y no se guardan en `achievements`.

## Consecuencias
- Hay que escribir y revisar los archivos de conocimiento (se hace una vez por deporte).
- Nueva tool `get_progress` y `get_sport_knowledge`; nueva tabla `achievements`.
- Resumen semanal por push los domingos, generado con los mismos datos.
