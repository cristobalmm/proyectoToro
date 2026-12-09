"use client";

import "./globals.css";

/** Último recurso si falla el layout raíz: reemplaza la página genérica "Application error" de Next.js. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="es-CL">
      <body className="min-h-dvh bg-page font-sans text-ink antialiased">
        <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col justify-center px-6">
          <h1 className="font-display text-[34px] font-extrabold leading-none">Algo falló</h1>
          <p className="mt-3 text-[15px] leading-[1.45]">
            Recarga para intentarlo de nuevo: lo que ya guardaste sigue ahí.
          </p>
          {error.digest && <p className="mt-2 text-xs text-muted">Código del error: {error.digest}</p>}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 h-[52px] rounded-2xl bg-btn font-semibold text-btn-text"
          >
            Recargar
          </button>
        </main>
      </body>
    </html>
  );
}
