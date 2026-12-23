"use client";

import { useEffect, useState } from "react";
import { signInWithGoogle } from "./actions";
import { CodeLogin } from "./CodeLogin";
import { GoogleButton } from "./GoogleButton";

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Las dos formas de entrar (ADR 0025). En la app instalada va primero el código: Google abre una hoja de Safari
 * aparte y la app queda atrapada en ella (con barra y X). En el navegador, Google primero, como siempre.
 */
export function LoginOptions() {
  const [installed, setInstalled] = useState<boolean | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- el servidor no sabe si la app está instalada
  useEffect(() => setInstalled(isStandalone()), []);

  const google = (
    <form action={signInWithGoogle}>
      <GoogleButton secondary={Boolean(installed)} />
    </form>
  );
  const divider = (
    <div className="my-5 flex items-center gap-3 text-[13px] text-muted" aria-hidden="true">
      <span className="h-px flex-1 bg-line" />o<span className="h-px flex-1 bg-line" />
    </div>
  );

  // Antes de saber dónde corre, se muestra el orden del navegador (es lo que se renderiza en el servidor).
  if (!installed) {
    return (
      <>
        {google}
        {divider}
        <CodeLogin primaryStyle={false} />
      </>
    );
  }
  return (
    <>
      <CodeLogin primaryStyle />
      {divider}
      {google}
      <p className="mt-2 text-[13px] leading-[1.45] text-muted">
        Con Google se abre Safari aparte dentro de la app. Con el código no sales de Toro.
      </p>
    </>
  );
}
