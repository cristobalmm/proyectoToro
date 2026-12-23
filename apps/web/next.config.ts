import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Los paquetes del monorepo se publican como TypeScript fuente: Next los compila.
  transpilePackages: ["@coach/core", "@coach/agent"],
  // Versión de este deploy (commit), para el aviso de versión nueva (UpdatePrompt + /api/version).
  env: { NEXT_PUBLIC_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
  // El service worker nunca se guarda en caché: así un cambio llega en la próxima visita (ADR 0024).
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  // Las reglas para agentes viven en CLAUDE.md: Next no genera su propio AGENTS.md en `pnpm dev` (ADR 0033).
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Volver a una pestaña ya visitada en los últimos 30 s es instantáneo (no se pide de nuevo al servidor).
    // Guardar algo (server actions con revalidatePath) invalida este caché: nunca se ve un dato viejo tuyo.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
