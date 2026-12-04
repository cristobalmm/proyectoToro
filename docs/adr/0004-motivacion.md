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

### Principio de motivación honesta
- Todo mensaje debe citar al menos **un dato real** del usuario.
- Reconocer el aporte real ("1.500 m sí suman: ~40 min de cardio moderado")
  **y** ser claro sobre lo que falta ("con 1 sesión semanal mantienes; con 2–3 vas a notar cambios").
- Si no hay mejora, decirlo y proponer qué cambiar. No se inventa progreso.

### Tarjeta post-sesión (salida estructurada del agente)
```json
{
  "headline": "1.500 m: tu nado más largo del mes",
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

## Consecuencias
- Hay que escribir y revisar los archivos de conocimiento (se hace una vez por deporte).
- Nueva tool `get_progress` y `get_sport_knowledge`; nueva tabla `achievements`.
- Resumen semanal por push los domingos, generado con los mismos datos.
