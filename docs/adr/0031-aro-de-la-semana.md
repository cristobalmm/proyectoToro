# ADR 0031 — El aro de la semana: la recompensa de cada registro

Fecha: 22 dic 2026 · Estado: aceptada (UX-4)

## Contexto
Registrar una sesión solo celebraba algo cuando se ganaba un logro (ADR 0030), y eso pasa pocas veces. El dueño quiere una app
"satisfactoria y adictiva" que dé ganas de volver **sin castigar** el descanso ni las rachas perdidas.

## Decisión
La meta de la semana es **el aro de la nariz del toro**, con un tramo por cada día de tu meta (`WeekRing`).

- **Al registrar**, el resumen parte por la semana: el aro aparece como estaba y se llena el tramo de ese día. Si con eso
  cumples la meta, el aro se cierra, se vuelve dorado y se dice la racha nueva. Si además ganaste una pieza, se anima después.
- **En Inicio**, el aro y la racha van en el encabezado, siempre a la vista. La racha solo aparece si hay una.
- **Qué sumó la sesión lo decide el core** (`weekStep`): un día más, meta cumplida, día extra u otra sesión del mismo día.
  Esta última no mueve el aro, y el texto lo dice: suma minutos, no días.
- **La racha es por semanas, nunca por días.** Una racha diaria empujaría a entrenar en los días de descanso, que son parte del plan.
- No se anima al reabrir el resumen, al corregir una sesión ya hecha ni con "reducir movimiento".
- El dibujo es decorativo para lectores de pantalla: los días y la racha van siempre en texto.

## Alternativas descartadas
- **Racha de días:** castiga el descanso.
- **Confeti en cada registro:** celebra igual un día más que cumplir la semana, y deja de decir algo.
- **Anillo por minutos:** la meta de la app son los días (ADR 0016); otra unidad daría dos metas distintas.

## Consecuencias
- Sin migración: todo sale de los registros y de la meta de cada semana.
- Con una meta propia de 0 días esta semana no hay aro.
- "Tu semana" pasa del final al comienzo del resumen.
