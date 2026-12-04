import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Los paquetes del monorepo se publican como TypeScript fuente: Next los compila.
  transpilePackages: ["@coach/core", "@coach/agent"],
};

export default nextConfig;
