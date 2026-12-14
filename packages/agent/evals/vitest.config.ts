// Configuración solo para `pnpm eval` (modelo real). `pnpm test` usa la de siempre y no toma los *.eval.ts.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["evals/**/*.eval.ts"],
    // Una tras otra: el cupo por minuto de Groq no aguanta casos en paralelo.
    fileParallelism: false,
    sequence: { concurrent: false },
    reporters: ["verbose"],
  },
});
