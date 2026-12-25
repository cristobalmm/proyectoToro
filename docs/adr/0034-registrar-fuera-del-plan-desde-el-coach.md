# ADR 0034: Registrar fuera del plan desde el Coach

- **Estado:** aceptado (25 dic 2026). Precisa ADR 0018 §1 y ADR 0023 (3b-2b).

## Contexto
"Jugué tenis intensamente durante 100 minutos", un día con natación en el plan: el Coach respondía que no podía
registrarlo y mandaba a Inicio. No era un error del modelo: `propose_log_session` solo aceptaba deportes que estuvieran
en el plan de ese día. En Inicio tampoco era directo: agregar algo hoy lo deja pendiente y después hay que registrarlo.

## Decisión
1. **`propose_log_session` también registra lo que no estaba en el plan**, de esta semana y hasta hoy. Pide los mismos
   datos y con las mismas barreras (nunca inventa minutos ni intensidad).
2. **Sigue siendo una tarjeta:** nada se guarda hasta "Aplicar".
3. **Se agrega como hecha, no como pendiente** (`done: true` en el pedido de agregar). Es un hecho: no genera
   advertencias y no sube la meta; cuenta como día entrenado.
4. **Lo que tenías para hoy sigue pendiente,** y la tarjeta lo dice. Jugar tenis no significa que no vayas a nadar.
   El motor solo reacomoda si lo que hiciste choca con sus sesiones (por ejemplo, una exigente mañana), y la tarjeta
   muestra qué cambia. Si con lo que hiciste el día pasa el tope diario (2 sesiones o 180 minutos), cede lo pendiente de
   hoy: un hecho nunca se rechaza. En un día pasado reacomoda siempre, como ya lo hacía.
5. **Va sola en su respuesta,** igual que un cambio al plan: al aplicarla queda otra versión del plan.

## Cómo se guarda
"Aplicar" llama a `logEditedSession` (ADR 0027), la misma acción de Inicio para días pasados: valida, agrega la sesión
y guarda el registro. No hay migración.

## Límites
- Solo tus deportes. Si no está en tu lista, el Coach lo dice y manda a Configuración.
- Una segunda sesión del mismo deporte el mismo día se toma como corrección de la primera (la tarjeta dice "Reemplaza").
- Dos sesiones fuera del plan en un mismo mensaje se registran de a una.
