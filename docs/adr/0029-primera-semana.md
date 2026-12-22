# ADR 0029 — La primera semana se mide con los días que quedaban

Fecha: 22 dic 2026 · Estado: aceptada

## Contexto
Quien armaba su semana un jueves veía de entrada "0 de 3 días" y, si no alcanzaba, partía con una semana fallida
(UX-2, fricción 10). No es justo exigir la semana completa cuando ya pasó la mitad.

## Decisión
- La meta de la semana en que terminaste de armar tu semana es **proporcional a los días que quedaban**, contando el
  de partida, redondeada y con mínimo 1 (`firstWeekTargetDays`). Con meta 3: martes 3, miércoles y jueves 2, viernes a
  domingo 1. Partiendo un lunes es la meta completa.
- La usan por igual el plan, Inicio, la racha, los logros y el coach (`weekTargetsOf`). Tus cambios de esa semana
  (quitar o agregar días, ADR 0018 §4) se suman a esa meta.
- Inicio lo explica en la frase de la semana, y Progreso en la nota del gráfico, que dibuja una sola línea de meta.
- **Sugerir subir la meta no la usa**: esa sugerencia pide semanas completas, así que la primera se mide entera.
- No se guarda nada nuevo: sale de `profiles.setup_completed_at`, que solo se escribe la primera vez.

## Alternativas descartadas
- **Mínimo entre la meta y los días que quedan**: con meta 3, partir un viernes pediría entrenar los 3 días seguidos.
- **No contar la primera semana**: quita la primera meta alcanzable, justo cuando más ayuda.

## Consecuencias
- Vale también para quienes ya usan la app: si su primera semana partió a la mitad, su racha y sus logros se recalculan.
- Si alguien ya había quitado días en su primera semana, ese ajuste ahora se suma a la meta rebajada y podría dejarla en 0
  (semana libre). No se corrigió con una migración: es una sola semana y ya pasada.
- Volver a guardar Ajustes no cambia la fecha de partida.
