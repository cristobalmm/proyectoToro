/** Lo que hay que escribir para borrar la cuenta: evita borrarla con un toque sin querer. */
export const DELETE_WORD = "BORRAR";

export const DELETE_UNKNOWN = "No pudimos confirmar si tu cuenta se borró. Recarga la página: si te pide entrar, ya no existe.";

export function confirmsDelete(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim().toUpperCase() === DELETE_WORD;
}

type AuthError = { code?: string; name?: string } | null;
export type AuthAdmin = {
  deleteUser: (id: string) => Promise<{ error: AuthError }>;
  getUserById: (id: string) => Promise<{ error: AuthError }>;
};

/**
 * Borra el usuario y dice qué pasó DE VERDAD. Un error no siempre significa que siga ahí: la respuesta se pudo perder
 * después de borrar, u otra pestaña lo borró antes. Por eso, ante un error, se pregunta si todavía existe.
 */
export async function removeUser(admin: AuthAdmin, id: string): Promise<"deleted" | "kept" | "unknown"> {
  const gone = (e: AuthError) => e?.code === "user_not_found";
  const { error } = await admin.deleteUser(id);
  if (!error || gone(error)) return "deleted";
  console.error("[cuenta] borrar", error.code ?? error.name);
  const check = await admin.getUserById(id);
  if (!check.error) return "kept";
  return gone(check.error) ? "deleted" : "unknown";
}
