# ADR 0037: Crecer desde sesiones cortas, sin alargar partidos

- **Estado:** aceptado (25 dic 2026). Precisa ADR 0017 §3, ADR 0021 (progresión) y ADR 0026.

## Contexto
- Con sesiones de 45 min el plan nunca crecía. El tope de +10% da 49, y al redondear a múltiplos de 5 vuelve a 45.
  En 16 semanas simuladas haciendo justo lo planificado, la duración no se movió.
- Al revés, con tenis o fútbol de foco el motor pedía una "sesión larga". Un partido dura lo que dura: no se le puede
  pedir a alguien que juegue 10 minutos más por practicar seguido (pedido de Cristóbal).

## Decisión
1. **Tenis y fútbol tienen duración fija** (`FIXED_DURATION_SPORTS`). Nunca hay sesión larga, invitación a alargar ni
   sugerencia de subir minutos. Para progresar se suman días, hasta 5. La duración típica se sigue cambiando a mano.
2. **En deportes sin impacto repetido, el tope deja subir al menos 5 min** (`LOW_IMPACT_SPORTS`: natación, gimnasio y
   peso corporal), desde un máximo de 10 min. Así 45 pasa a 50, y 50 a 55. Desde 60 min manda el +10%.
3. **Trote y trekking siguen con +10% estricto.** Ahí queda la salida del ADR 0026: "puedes llegar a 49".

## Por qué
La evidencia del +10% por sesión (F24) es de corredores y de lesiones por impacto. En los demás deportes se aplicaba por
precaución, no por estudios propios. 5 minutos de nado sobre 45 son 11%: la diferencia con la regla es de un minuto, y a
cambio el plan puede avanzar. Es un criterio práctico, no una conclusión de un estudio.

## Límites
- Si tu partido más largo del mes fue más corto que tu duración típica, el tope lo sigue recortando hacia abajo.
- `spikeCap` necesita saber el deporte. Sin él usa +10%.
