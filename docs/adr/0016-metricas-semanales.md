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
