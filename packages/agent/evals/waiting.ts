// Proveedor que espera el límite por minuto y repite LA MISMA petición (3.ª corrida de `pnpm eval`, 14 dic 2026):
// repetir el caso entero gastaba otra vez la primera petición y volvía a chocar, una y otra vez ("Used ~6.600").
// Solo para las evaluaciones: en la app, la segunda petición pasa al modelo de respaldo, que tiene su propio cupo.
import { type ChatProvider, RateLimitError } from "../src/provider";

export interface WaitOptions {
  sleep: (ms: number) => Promise<void>;
  /** Para contarle a la persona que corre las evaluaciones qué pasó. */
  onWait?: (seconds: number, detail: string | undefined) => void;
  /** Esperas por petición, como máximo. */
  maxWaits?: number;
  /** Hora límite (Date.now()): si la espera la pasaría, se rinde con el error del límite (no con un "no disponible"). */
  deadline?: number;
}

export function waitOnMinuteLimits(inner: ChatProvider, opts: WaitOptions): ChatProvider {
  const maxWaits = opts.maxWaits ?? 6;
  return {
    complete: async (req) => {
      for (let waits = 0; ; waits++) {
        try {
          return await inner.complete(req);
        } catch (e) {
          // Solo lo que se libera solo y pronto; un cupo diario o una petición demasiado grande no se arreglan esperando.
          const info = e instanceof RateLimitError ? e.info : undefined;
          const frees = info && (info.kind === "minute" || info.kind === "overloaded" || info.kind === "unknown");
          if (!frees || waits >= maxWaits || (info.retryAfterS ?? 0) > 120) throw e;
          const seconds = Math.min(65, Math.ceil(info.retryAfterS ?? 20) + 1);
          if (opts.deadline !== undefined && Date.now() + seconds * 1000 > opts.deadline) throw e;
          opts.onWait?.(seconds, info.detail);
          await opts.sleep(seconds * 1000);
        }
      }
    },
  };
}
