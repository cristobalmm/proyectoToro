import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";

/** Por qué no se pudo guardar, con un texto honesto para cada causa. */
export type SaveFailure = { reason: "new_version" | "offline" | "unknown"; message: string };

export const SAVE_FAILURE_TEXT = {
  new_version: "La app se actualizó mientras la tenías abierta. Recarga la página para guardar: lo que ya guardaste sigue ahí.",
  offline: "Sin conexión. Inténtalo de nuevo cuando vuelvas a tener señal.",
  unknown: "No se pudo guardar. Inténtalo de nuevo.",
} as const;

/**
 * Para el `catch` de una server action en el navegador. Primero deja pasar lo que Next.js necesita manejar
 * (p. ej. `redirect("/login")` si tu sesión venció): eso nunca se muestra como error. Después distingue:
 * - una versión nueva de la app (el servidor ya no reconoce la acción vieja: reintentar no sirve, hay que recargar);
 * - sin conexión;
 * - otro error.
 */
export function saveFailure(e: unknown, online: boolean = typeof navigator === "undefined" ? true : navigator.onLine): SaveFailure {
  unstable_rethrow(e);
  const reason: SaveFailure["reason"] = unstable_isUnrecognizedActionError(e) ? "new_version" : !online ? "offline" : "unknown";
  return { reason, message: SAVE_FAILURE_TEXT[reason] };
}
