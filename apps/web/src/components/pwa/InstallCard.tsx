"use client";

import { useEffect, useState } from "react";
import { installView, isIOS, type InstallView } from "@/lib/pwa/install";
import { clearInstallPrompt, onInstallPromptChange, savedInstallPrompt } from "@/lib/pwa/install-prompt";

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Tarjeta de Ajustes para instalar la app (ADR 0024). En iPhone no existe un botón de instalar: se explican los
 * pasos de Compartir. En iPhone, los avisos solo llegan con la app instalada.
 */
export function InstallCard() {
  // null hasta montar: lo que se muestra depende del navegador.
  const [view, setView] = useState<InstallView | null>(null);
  // Si el usuario rechaza el aviso del navegador, se muestran las instrucciones del menú.
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const ios = isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    const update = () =>
      setView(installView({ standalone: isStandalone(), ios, canPrompt: savedInstallPrompt() !== null }));
    update();
    const off = onInstallPromptChange((change) => {
      if (change === "installed") setView("installed");
      else if (change === "available") update();
      // "cleared": el aviso se usó; lo maneja install() (aceptado o rechazado).
    });
    return off;
  }, []);

  if (view === null) return null;
  const shown: InstallView = view === "prompt" && dismissed ? "manual" : view;

  const install = async () => {
    const prompt = savedInstallPrompt();
    if (!prompt) return setView("manual");
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") setView("installed");
      else setDismissed(true);
    } catch {
      setDismissed(true);
    } finally {
      // Un aviso del navegador sirve una sola vez.
      clearInstallPrompt();
    }
  };

  return (
    <section aria-labelledby="install-title" className="mx-6 mt-6 rounded-[18px] bg-white px-4 py-3.5 ring-[1.5px] ring-line">
      <h2 id="install-title" className="font-semibold">
        {shown === "installed" ? "App instalada" : "Instala la app"}
      </h2>
      {shown === "installed" && <p className="mt-1 text-[13px] leading-[1.45] text-muted">La estás usando desde el ícono de tu pantalla de inicio.</p>}
      {shown === "ios" && (
        <>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-[14px] leading-[1.45]">
            <li>
              Toca <span className="font-semibold">Compartir</span> (el cuadrado con una flecha hacia arriba; si no lo ves,
              toca ⋯ y luego Compartir).
            </li>
            <li>
              Elige <span className="font-semibold">Agregar a inicio</span>. Si aparece &quot;Abrir como app web&quot;, déjalo activado.
            </li>
            <li>Abre Toro desde el ícono nuevo.</li>
          </ol>
          <p className="mt-2 text-[13px] leading-[1.45] text-muted">
            Puede que tengas que iniciar sesión de nuevo la primera vez que la abras desde el ícono: la app instalada guarda
            sus datos aparte de Safari. En iPhone, los avisos solo funcionan con la app instalada.
          </p>
        </>
      )}
      {shown === "prompt" && (
        <>
          <p className="mt-1 text-[13px] leading-[1.45] text-muted">Queda con su ícono, se abre sin la barra del navegador y puede mandarte avisos.</p>
          <button type="button" onClick={install} className="mt-2.5 h-11 w-full rounded-full bg-btn text-sm font-semibold text-btn-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            Instalar
          </button>
        </>
      )}
      {shown === "manual" && (
        <p className="mt-1 text-[13px] leading-[1.45] text-muted">
          Desde el menú del navegador, elige &quot;Instalar app&quot; o &quot;Agregar a la pantalla de inicio&quot;.
        </p>
      )}
    </section>
  );
}
