"use client";

import { useEffect, useState } from "react";
import { isIOS } from "@/lib/pwa/install";
import { signInWithGoogle } from "./actions";
import { CodeLogin } from "./CodeLogin";
import { GoogleButton } from "./GoogleButton";

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Las dos formas de entrar (ADR 0025), separadas por la pregunta que la persona sí sabe responder: ¿es tu primera
 * vez? (ADR 0044). Solo Google crea cuentas. En el iPhone con la app instalada va primero el código: Google abre una
 * hoja de Safari aparte y la app queda atrapada en ella (con barra y X). En lo demás, Google primero.
 */
export function LoginOptions() {
  const [codeFirst, setCodeFirst] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el servidor no sabe si la app está instalada
    setCodeFirst(isStandalone() && isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints));
  }, []);

  const google = (
    <section aria-labelledby="login-new">
      <h2 id="login-new" className="mb-2.5 text-base font-semibold">
        ¿Primera vez en Toro?
      </h2>
      <form action={signInWithGoogle}>
        <GoogleButton secondary={codeFirst} />
      </form>
      <p className="mt-2 text-[13px] leading-[1.45] text-muted">
        {codeFirst
          ? "Tu cuenta se crea con Google, que se abre en una ventana aparte. Cuando veas «Arma tu semana», ciérrala con la X y entra aquí con un código al mismo correo."
          : "Tu cuenta se crea con Google. Si ya tienes una, también puedes entrar por aquí."}
      </p>
    </section>
  );
  const code = (
    <section aria-labelledby="login-code-title">
      <h2 id="login-code-title" className="mb-2.5 text-base font-semibold">
        ¿Ya tienes cuenta? Entra con un código
      </h2>
      <CodeLogin primaryStyle={codeFirst} />
    </section>
  );
  const divider = <div className="my-6 h-px bg-line" aria-hidden="true" />;

  // Antes de saber dónde corre, se muestra el orden del navegador (es lo que se renderiza en el servidor).
  // Las claves conservan lo escrito si el orden cambia.
  return codeFirst ? [<div key="code">{code}</div>, <div key="line">{divider}</div>, <div key="google">{google}</div>] : [<div key="google">{google}</div>, <div key="line">{divider}</div>, <div key="code">{code}</div>];
}
