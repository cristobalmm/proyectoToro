# ADR 0026: Duraciones en múltiplos de 5

- **Estado:** aceptado (22 dic 2026), UX-1b. Precisa ADR 0017 §2 y ADR 0018 §5.

## Contexto
"Fútbol, 38 min" se ve arbitrario (feedback del dueño, 18 dic 2026). El número salía del tope de seguridad: 10 % más
que la sesión más larga de 30 días (35 × 1,1 = 38,5 → 38). El dueño pidió múltiplos de 5 **sin pasar el tope**.

## Decisión
1. **Lo que calcula el motor va en múltiplos de 5, siempre hacia abajo** (`roundedSpikeCap` y la sesión larga). Hacia
   arriba o al más cercano podría pasar el tope.
2. **Tu duración típica no se toca.** Si en Ajustes escribiste 42, el plan dice 42: es tu número, no uno calculado.
3. **El tope no cambia.** `spikeCap` y la advertencia `session_spike` siguen en 10 % exacto: si editas la sesión a
   38 min, no hay advertencia. La alternativa que propone la app sí va redondeada.
4. Con un tope menor a 10 min no se redondea: recortaría hasta la mitad de la sesión.

## Consecuencia: bajo 50 min el plan no crece solo
Entre 10 y 45 min, el 10 % es menos de 5: con un máximo de 35, el tope es 38 y redondeado vuelve a ser 35. Si siempre
haces justo lo planificado, el plan se queda en 35 aunque tu duración típica sea mayor. Antes subía 35 → 38 → 41.

Se resuelve con honestidad y sin volver a los números raros: cuando pasa eso, "¿Por qué esta sesión?" dice hasta
cuánto puedes llegar ("puedes llegar a 38"). Al registrar esos 38, el tope pasa a 41 y el plan sube a 40.

Lo mismo pasa si ya haces tu duración típica (45 con máximo 45: tope 49). Ahí la sesión larga desaparece, porque
redondeada no supera los 45, y la sugerencia de subir 5 min tampoco cabe. Para no dejarte sin salida, el motor marca la
última sesión base del foco con la razón `stretch` ("puedes llegar a 49 min"): al hacerla, el tope pasa a 53 y vuelven
la larga (50) y la sugerencia. La invitación no aparece en sesiones ya resueltas ni en las de recuperación.

Alternativas descartadas:
- Redondear al más cercano: pasa el tope (38 → 40).
- Usar el número exacto cuando el plan se estanca: devuelve justo el "38 min" que motivó el cambio.
