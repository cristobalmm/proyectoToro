// Textos de la edición del plan que también usa el chat del coach (un componente cliente): viven aquí, livianos,
// para no llevar el flujo de edición ni el motor al navegador solo por una constante.

/** El plan cambió entre que se mostró y se guardó. */
export const STALE = "Tu plan cambió mientras lo editabas. Cierra y revisa tu plan actualizado.";

/** Cómo empieza la nota de un plan que reacomodó lo del motor al editar (la muestra Hoy); sigue qué cambió. */
export const REARRANGED_ON_EDIT = "Editaste tu semana y reacomodé lo que queda";

/** Pediste otro día y el motor no encontró ninguno: no se guarda nada (si no, la sesión desaparecería). */
export const NO_OTHER_DAY = "El motor no encontró otro día para esta sesión esta semana, así que no cambié nada.";

/** Pediste otro día, pero la meta se cumple sin esta sesión: el motor completa días de meta, no agrega extras. */
export const GOAL_COVERED =
  "Tu meta de esta semana queda cubierta sin esta sesión, así que el motor no agrega otro día y no cambié nada. Si la quieres hacer igual, elige tú el día en Editar.";

/** La semana ya se cerró para registrar (más de una atrás, o la base todavía no tiene la migración 0024). */
export const WEEK_CLOSED = "No se pudo guardar: esa semana ya está cerrada para registrar.";
