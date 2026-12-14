"use client";

import { useSyncExternalStore } from "react";
import { LoadingBull } from "@/components/brand/LoadingBull";
import { BottomNav } from "@/components/nav/BottomNav";
import type { SportTheme } from "@/lib/sport-theme";
import { THEME_COOKIE, themeFromCookie } from "@/lib/theme-cookie";

const noSubscribe = () => () => {};
const readTheme = () => themeFromCookie(document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`))?.[1]);

/**
 * Pantalla de carga mientras el servidor arma la página (loading.tsx): el toro se llena faceta por faceta con los
 * colores del último deporte que viste. Aparece al instante al tocar la barra inferior, así se nota que la app respondió.
 * El tema se lee en el navegador al mostrarla (Next guarda en caché este fallback; leerlo en el servidor dejaría un
 * color viejo). Sin cookie, o antes de llegar al navegador, natación.
 * `nav`: sin barra donde la página real no la tiene (p. ej. Ajustes la oculta en la primera configuración).
 * `theme`: fijo para páginas que siempre usan el mismo (Ajustes y el login van en natación), así no cambia de color.
 */
export function LoadingScreen({ nav = true, theme: fixed }: { nav?: boolean; theme?: SportTheme }) {
  const remembered = useSyncExternalStore<SportTheme>(noSubscribe, readTheme, () => "swimming");
  const theme = fixed ?? remembered;
  return (
    <div data-sport={theme} className="min-h-dvh bg-page text-ink">
      {/* Fuera de <main aria-busy>: algunos lectores no anuncian lo que está dentro de una región ocupada. */}
      <p className="sr-only" role="status">
        Cargando…
      </p>
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col items-center justify-center px-6 pb-24" aria-busy="true">
        <LoadingBull size={112} />
        <p aria-hidden="true" className="mt-3 font-display text-[28px] font-extrabold leading-none">
          proyectoToro
        </p>
      </main>
      {nav && <BottomNav />}
    </div>
  );
}
