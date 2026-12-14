// Textos del registro que comparten la hoja de Registrar (server action) y el chat del coach.
// (Un archivo "use server" solo puede exportar funciones: por eso viven aquí.)

/** La sesión cambió (de plan, semana o deporte) entre que se mostró y se guardó. */
export const LOG_STALE = "Esta sesión ya no se puede registrar: cambió el plan o la semana. Cierra y revisa tu plan actualizado.";

/** Lo mismo, dicho en el chat del coach (ahí no hay hoja que cerrar). */
export const LOG_STALE_CHAT = "Esa sesión ya no se puede registrar: cambió el plan o la semana. Revisa tu plan actualizado en Inicio.";
