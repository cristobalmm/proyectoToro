/** El login no usa la pantalla de carga de la app (sin barra inferior: aún no hay sesión). */
export default function Loading() {
  return <main className="min-h-dvh bg-page" aria-busy="true" />;
}
