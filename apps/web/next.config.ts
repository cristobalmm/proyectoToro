import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Los paquetes del monorepo se publican como TypeScript fuente: Next los compila.
  transpilePackages: ["@coach/core", "@coach/agent"],
  experimental: {
    // Volver a una pestaña ya visitada en los últimos 30 s es instantáneo (no se pide de nuevo al servidor).
    // Guardar algo (server actions con revalidatePath) invalida este caché: nunca se ve un dato viejo tuyo.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
