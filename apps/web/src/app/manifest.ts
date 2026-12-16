import type { MetadataRoute } from "next";

/**
 * Manifest de la PWA (Fase 4, ADR 0024): nombre, íconos y modo app (sin barra del navegador). Next lo sirve en
 * /manifest.webmanifest y agrega el <link> solo. El ícono "maskable" tiene el toro más chico y fondo hasta el borde,
 * para que Android lo recorte en círculo sin cortarlo.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "proyectoToro",
    short_name: "Toro",
    description: "Tu coach deportivo adaptativo",
    lang: "es-CL",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b3a53",
    theme_color: "#0b3a53",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
