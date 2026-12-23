"use client";

import { useEffect, useRef, useState } from "react";
import { deletePushSubscription, isMyPushSubscription, savePushSubscription, sendTestPush } from "@/app/actions/push";
import { isIOS } from "@/lib/pwa/install";
import { sameKey, vapidKeyToBytes } from "@/lib/push/subscription";
import { notificationsView, type NotificationsView } from "@/lib/push/view";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** El service worker listo, o null si no llega a tiempo (no debería pasar: lo registra el layout). */
async function readyRegistration(): Promise<ServiceWorkerRegistration | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((r) => (timer = setTimeout(() => r(null), 5000)));
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** La suscripción actual del navegador, sin esperar (si no hay service worker, no hay suscripción). */
async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

/**
 * Tarjeta "Avisos" de Ajustes (ADR 0024, 4b). El permiso se pide solo al tocar "Activar avisos" (lo exige iPhone).
 * En iPhone los avisos existen solo con la app instalada.
 */
export function NotificationsCard() {
  const [view, setView] = useState<NotificationsView | null>(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const busyRef = useRef(false);

  const refresh = async () => {
    const iphone = isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    setIos(iphone);
    const supported = pushSupported();
    let subscribed = false;
    let mine = false;
    if (supported) {
      const sub = await currentSubscription();
      // Una suscripción creada con otra llave (se cambiaron las del servidor) ya no recibe nada: cuenta como apagada.
      subscribed = Boolean(sub && VAPID_PUBLIC_KEY && sameKey(sub.options.applicationServerKey, vapidKeyToBytes(VAPID_PUBLIC_KEY)));
      // En un teléfono compartido la suscripción puede estar a nombre de otra cuenta: se pregunta al servidor.
      // Si la consulta falla (sin red), se muestra "Activar": al tocarlo se vuelve a guardar a tu nombre.
      mine = Boolean(sub && subscribed && (await isMyPushSubscription(sub.endpoint).catch(() => false)));
    }
    setView(
      notificationsView({
        hasKey: Boolean(VAPID_PUBLIC_KEY),
        ios: iphone,
        standalone: isStandalone(),
        supported,
        permission: "Notification" in window ? Notification.permission : "unknown",
        subscribed,
        mine,
      }),
    );
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el estado de los avisos vive en el navegador
    refresh().catch(() => setView("unsupported"));
  }, []);

  /** Una acción a la vez (evita dobles toques). */
  const run = async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch {
      setMessage("Algo falló. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      busyRef.current = false;
      setBusy(false);
      await refresh().catch(() => undefined);
    }
  };

  const activate = () =>
    run(async () => {
      // El permiso se pide aquí, como respuesta a tu toque.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage(permission === "denied" ? null : "No se activaron: no diste el permiso.");
        return;
      }
      const reg = await readyRegistration();
      if (!reg) return setMessage("La app aún no termina de cargar. Inténtalo de nuevo en unos segundos.");
      const key = vapidKeyToBytes(VAPID_PUBLIC_KEY);
      let sub = await reg.pushManager.getSubscription();
      // Una suscripción creada con otra llave (se cambiaron las llaves del servidor) ya no sirve: se rehace.
      if (sub && !sameKey(sub.options.applicationServerKey, key)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      let r: Awaited<ReturnType<typeof savePushSubscription>>;
      try {
        r = await savePushSubscription(sub.toJSON());
      } catch (e) {
        // Sin respuesta del servidor: se deshace en el navegador, para que no quede "activado" a medias.
        await sub.unsubscribe().catch(() => undefined);
        throw e;
      }
      if (!r.ok) {
        // Si el servidor no la guardó, se deshace también en el navegador: así lo que ves es lo que hay.
        await sub.unsubscribe().catch(() => undefined);
        setMessage(r.error);
        return;
      }
      setMessage("Avisos activados en este dispositivo.");
    });

  const deactivate = () =>
    run(async () => {
      const sub = await currentSubscription();
      if (!sub) return;
      const r = await deletePushSubscription(sub.endpoint);
      await sub.unsubscribe();
      setMessage(r.ok ? "Avisos desactivados en este dispositivo." : r.error);
    });

  const test = () =>
    run(async () => {
      const r = await sendTestPush();
      setMessage(r.ok ? (r.detail ?? "Prueba enviada.") : r.error);
    });

  if (view === null) return null;

  const button =
    "h-11 rounded-full px-4 text-sm font-semibold disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  return (
    <section aria-labelledby="notif-title" className="mx-6 mt-2.5 rounded-[18px] bg-white px-4 py-3.5 ring-[1.5px] ring-line">
      <h2 id="notif-title" className="font-semibold">
        Avisos {view === "on" && <span className="text-[13px] font-normal text-muted">· activados</span>}
      </h2>
      <p className="mt-1 text-[13px] leading-[1.45] text-muted">
        {view === "not_configured" && "Los avisos todavía no están configurados en el servidor."}
        {view === "install_first" && "En iPhone, los avisos funcionan solo con la app instalada: instálala (arriba) y ábrela desde el ícono."}
        {view === "unsupported" && "Este navegador no permite avisos."}
        {view === "denied" &&
          (ios
            ? "Bloqueaste los avisos. Para activarlos: Ajustes del iPhone → Notificaciones → Toro."
            : "Bloqueaste los avisos. Para activarlos, permítelos en la configuración de este sitio en tu navegador.")}
        {view === "off" && "Un aviso en la mañana con tu sesión del día, y otro si el plan cambia."}
        {view === "on" && "Te llegan en este dispositivo: en la mañana tu sesión del día, y si el plan cambia."}
      </p>
      {view === "off" && (
        <button type="button" onClick={activate} disabled={busy} className={`mt-2.5 w-full bg-btn text-btn-text ${button}`}>
          {busy ? "Activando…" : "Activar avisos"}
        </button>
      )}
      {view === "on" && (
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={test} disabled={busy} className={`flex-1 bg-btn text-btn-text ${button}`}>
            Enviarme una prueba
          </button>
          <button type="button" onClick={deactivate} disabled={busy} className={`border-[1.5px] border-line ${button}`}>
            Desactivar
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="mt-2 text-[13px] font-semibold leading-[1.45]">
          {message}
        </p>
      )}
    </section>
  );
}
