import { BottomNav } from "@/components/nav/BottomNav";

/**
 * Pantalla de carga mientras el servidor arma la página (loading.tsx). Aparece al instante al tocar la barra
 * inferior: así se nota que la app respondió, aunque los datos tarden. Sin animación si se pide menos movimiento.
 */
/**
 * `title`: solo si la página siempre se titula igual (si no, un bloque gris para no mostrar un título equivocado).
 * `nav`: sin barra donde la página real no la tiene (p. ej. Ajustes la oculta en la primera configuración).
 */
export function PageSkeleton({ title, nav = true }: { title?: string; nav?: boolean }) {
  const block = "rounded-[22px] bg-line/70 motion-safe:animate-pulse";
  return (
    <div className="min-h-dvh bg-page text-ink">
      {/* Fuera de <main aria-busy>: algunos lectores no anuncian lo que está dentro de una región ocupada. */}
      <p className="sr-only" role="status">
        Cargando…
      </p>
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col px-6 pb-24 pt-12" aria-busy="true">
        <div className="h-4 w-40 rounded-full bg-line/70 motion-safe:animate-pulse" aria-hidden="true" />
        {title ? (
          <h1 className="mt-1.5 font-display text-[34px] font-extrabold leading-none">{title}</h1>
        ) : (
          <div className="mt-1.5 h-[34px] w-56 rounded-xl bg-line/70 motion-safe:animate-pulse" aria-hidden="true" />
        )}
        <div className={`mt-4 h-[290px] ${block}`} aria-hidden="true" />
        <div className={`mt-4 h-16 ${block}`} aria-hidden="true" />
        <div className={`mt-4 h-28 ${block}`} aria-hidden="true" />
      </main>
      {nav && <BottomNav />}
    </div>
  );
}
