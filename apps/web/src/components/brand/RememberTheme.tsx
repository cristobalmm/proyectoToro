"use client";

import { useEffect } from "react";
import type { SportTheme } from "@/lib/sport-theme";
import { THEME_COOKIE } from "@/lib/theme-cookie";

/** Guarda el tema que se está viendo, para que la próxima pantalla de carga use los mismos colores. */
export function RememberTheme({ theme }: { theme: SportTheme }) {
  useEffect(() => {
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax${secure}`;
  }, [theme]);
  return null;
}
