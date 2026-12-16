// El aviso de instalación de Chrome/Edge (`beforeinstallprompt`) llega una sola vez, normalmente al cargar la
// primera página. Se captura apenas carga la app (lo llama ServiceWorker, en el layout) y se guarda aquí, para que la
// tarjeta de Ajustes lo encuentre aunque se haya llegado a Ajustes navegando dentro de la app (ADR 0024).

/** El evento de Chrome/Edge (no está en los tipos de TypeScript). */
export type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let saved: InstallPromptEvent | null = null;
/** Qué pasó: el navegador ofrece instalar, se instaló, o el aviso ya se usó. */
export type InstallPromptChange = "available" | "installed" | "cleared";
const listeners = new Set<(change: InstallPromptChange) => void>();
let started = false;

const notify = (change: InstallPromptChange) => listeners.forEach((l) => l(change));

/** Empieza a escuchar (una vez por carga). */
export function captureInstallPrompt(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    saved = e as InstallPromptEvent;
    notify("available");
  });
  window.addEventListener("appinstalled", () => {
    saved = null;
    notify("installed");
  });
}

export const savedInstallPrompt = () => saved;

/** Se usó (o se descartó): ya no sirve. */
export function clearInstallPrompt(): void {
  saved = null;
  notify("cleared");
}

export function onInstallPromptChange(listener: (change: InstallPromptChange) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
