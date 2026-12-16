// Service worker de proyectoToro (Fase 4, ADR 0024). Solo maneja avisos (push): no guarda nada en caché ni
// funciona sin conexión (decisión del dueño). Safari exige mostrar un aviso por cada push que llega; aquí siempre se
// muestra uno.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  // Un JSON que no es objeto (por ejemplo, null) igual debe mostrar un aviso.
  if (!data || typeof data !== "object") data = {};
  const title = typeof data.title === "string" && data.title ? data.title : "proyectoToro";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/icons/icon-192.png",
      lang: "es-CL",
      // Un aviso por tipo: el de mañana reemplaza al de ayer en vez de apilarse.
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url: typeof data.url === "string" ? data.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Solo rutas de esta misma app.
  let url = new URL("/", self.location.origin);
  try {
    const target = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : "/", self.location.origin);
    if (target.origin === self.location.origin) url = target;
  } catch {
    // URL rara: se abre el inicio.
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // Si ya hay una ventana en esa ruta, basta con traerla al frente.
      const same = windows.find((w) => w.url === url.href);
      if (same && "focus" in same) return same.focus();
      const ours = windows.find((w) => new URL(w.url).origin === self.location.origin && "focus" in w);
      if (ours) {
        // navigate() falla si la ventana aún no la controla este service worker: entonces se abre una nueva.
        return ours
          .focus()
          .then((c) => (c && "navigate" in c ? c.navigate(url.href) : self.clients.openWindow(url.href)))
          .catch(() => self.clients.openWindow(url.href));
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
