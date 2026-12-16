// Qué mostrar para instalar la app (ADR 0024). Puro: recibe lo que detecta el navegador.

export type InstallView =
  /** Ya abierta como app (desde el ícono). */
  | "installed"
  /** iPhone/iPad en el navegador: se instala con Compartir → Agregar a inicio (no hay botón posible). */
  | "ios"
  /** Chrome/Edge en Android o computador ofrecen instalar con un botón. */
  | "prompt"
  /** Otro navegador: se indica el menú. */
  | "manual";

/** iPhone o iPad (el iPad moderno se presenta como Mac, pero con pantalla táctil). */
export function isIOS(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

export function installView(e: { standalone: boolean; ios: boolean; canPrompt: boolean }): InstallView {
  if (e.standalone) return "installed";
  if (e.ios) return "ios";
  return e.canPrompt ? "prompt" : "manual";
}
