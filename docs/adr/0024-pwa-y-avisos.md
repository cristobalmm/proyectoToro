# ADR 0024: App instalable (PWA) y avisos push

- **Estado:** aceptado (16 dic 2026), Fase 4 del ROADMAP.
- **Decisiones del dueño:** las recomendadas.
  - Tareas diarias de Vercel a hora fija.
  - Aviso de la mañana con la sesión del día y aviso cuando el plan cambia.
  - Sin modo sin conexión.

## Contexto
- **iPhone:** el push web funciona solo en apps agregadas a la pantalla de inicio (iOS 16.4 o más), no dentro de
  Safari. El permiso se pide como respuesta a un toque de la persona. Safari exige mostrar un aviso por cada push que
  llega; si no, revoca el permiso. La app instalada guarda sus datos aparte de Safari, así que puede que haya que
  iniciar sesión de nuevo al abrirla desde el ícono (falta confirmarlo en un iPhone real, junto con que la vuelta
  del login de Google quede dentro de la app).
- **Vercel Hobby (gratis):**
  - cada tarea programada corre como máximo una vez al día;
  - la hora no es exacta: cae en cualquier momento dentro de la hora programada;
  - se permiten hasta 100 tareas por proyecto.
- **Replanificación:** hoy ocurre solo al abrir la app (`ensureWeekPlan`). Para avisar de un cambio sin que la persona
  abra nada, la tarea de la mañana tiene que replanificar primero.
- **Base:** `push_subscriptions` ya existe (0001), con RLS (0005) y permisos (0008).

## Decisiones
1. **4a. Instalable:**
   - `app/manifest.ts` (standalone, `es-CL`, tema `#0b3a53`);
   - íconos 192/512 y uno *maskable* (toro al 52 %, fondo hasta el borde), generados desde `app/icon.svg`; en iPhone
     se usa el `app/apple-icon.png` (180, opaco) que ya existía;
   - `appleWebApp` en el layout;
   - `public/sw.js`, solo avisos:
     - `push` siempre muestra un aviso, aunque el contenido venga vacío o roto;
     - `notificationclick` abre solo rutas de la app: si ya hay una ventana, la trae al frente; si no puede navegarla,
       abre una nueva;
     - se sirve sin caché y el middleware ya lo deja pasar;
   - el aviso de instalación de Chrome (`beforeinstallprompt`) llega una sola vez: se captura apenas carga la app
     (`lib/pwa/install-prompt.ts`), para que Ajustes lo encuentre aunque se llegue navegando;
   - en Ajustes, `InstallCard`: pasos de Compartir en iPhone, botón del navegador en Chrome o Edge, o el menú en otros.
     Su lógica está en `lib/pwa/install.ts`, con tests.
2. **4b. Activar avisos:**
   - llaves VAPID en las variables de entorno;
   - botones "Activar avisos" y "Enviarme una prueba" en Ajustes;
   - la suscripción se guarda en `push_subscriptions` (RLS) y el envío usa la librería `web-push` (gratis).
   - Implementado así:
     - El permiso se pide solo al tocar "Activar avisos" (iPhone lo exige). En iPhone sin instalar, la tarjeta pide
       instalar primero. Lógica de la tarjeta en `lib/push/view.ts`, con tests.
     - `savePushSubscription` (acción de servidor) verifica la sesión, valida la suscripción y la guarda con la llave
       secreta: un `upsert` por `endpoint` (único) que la reasigna aunque fuera de otra cuenta (teléfono compartido,
       cambio de sesión), y deja las 5 más recientes por persona.
     - Solo se aceptan `endpoint` https de servicios de push conocidos (Apple, Google, Mozilla, Microsoft;
       `lib/push/subscription.ts`, con tests): el servidor les manda peticiones, y no debe poder usarse para llamar a
       cualquier dirección.
     - `lib/push/send.ts` (solo servidor): VAPID desde `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y
       `VAPID_SUBJECT`; TTL de 12 h; 404/410 → la suscripción se borra.
     - Si faltan las llaves, la tarjeta dice "no configurados" y nada se rompe (la app funciona sin avisos).
     - Migración 0022: la persona ya no puede insertar ni editar sus filas directo (solo ver y borrar: se quitan los
       `GRANT` y la política queda solo para `select` y `delete`). Si pudiera,
       pondría cualquier `endpoint` y se saltaría la lista de servicios. Además `sendPush` vuelve a revisar el
       `endpoint` antes de enviar. Se agrega `updated_at`: el guardado es un `upsert` por `endpoint` (un solo paso) y
       se dejan las 5 más recientes por `updated_at`.
     - Teléfono compartido: la tarjeta muestra "activados" solo si la suscripción del navegador está a tu nombre en
       el servidor y con la llave actual, y "Cerrar sesión" primero quita los avisos de ese dispositivo.
     - Si se cambian las llaves VAPID, el navegador rehace la suscripción al activar. Un 401/403 del servicio no
       borra filas (podría ser un error de configuración nuestro y borraría todas); solo 404/410.
3. **4c. Avisos diarios:**
   - una tarea de Vercel en la mañana: por cada persona con avisos, `ensureWeekPlan` y **un** aviso honesto ("cambió
     tu plan…" si replanificó; si no, la sesión de hoy);
   - protegida con `CRON_SECRET`;
   - se borran las suscripciones vencidas (404/410).
   - Implementado así:
     - `vercel.json` (en `apps/web`, la raíz del proyecto en Vercel): `0 10 * * *` = 10:00 UTC, o sea entre 7:00 y
       7:59 en Chile en verano (el dueño eligió 7:00) y entre 6:00 y 6:59 en invierno. Vercel solo la corre en
       producción.
     - `app/api/cron/morning/route.ts`: exige `Authorization: Bearer $CRON_SECRET` (comparación en tiempo
       constante; sin secreto o con uno de menos de 16 caracteres, 401). `maxDuration` 60 s.
     - `lib/push/morning-run.ts`: por cada persona con avisos (hasta 60, de a 3, y no empieza nuevas pasados 45 s),
       igual que la pantalla Hoy: calendario → `ensureWeekPlan`. `ensureWeekPlan` ahora devuelve lo que hizo **esa
       llamada**: "created", "changed" (rehízo y las sesiones desde hoy cambiaron, o reemplazó una tuya) o "same"
       (no hizo nada, o rehízo y quedó igual). Así el aviso no dice "cambió" si quedó igual, ni cuenta lo que
       hiciste tú en la app mientras tanto. Excepción conocida, poco probable: si el lunes abres la app justo
       mientras corre la tarea, `save_week_plan` devuelve tu plan recién creado y la tarea igual dice "Tu semana
       está lista" (es cierto, solo que no la armó ella).
     - `lib/push/morning.ts` (con tests) arma el aviso: semana nueva o plan cambiado → siempre avisa (con la sesión
       de hoy, "Lo de hoy ya está registrado" o "Hoy toca descanso"); día normal → "Hoy: Natación, 45 min" con la
       intensidad; descanso (o lo de hoy ya hecho) sin cambios → **no** avisa (sin ruido).
     - Un aviso por persona y día: migración 0023, `profiles.morning_sent_on` (solo la escribe el servidor). Se marca
       justo antes de enviar, con una condición, así dos corridas a la vez avisan una sola vez (la que marca primero:
       en el caso raro de que sean simultáneas, puede ganar "Hoy: …" sobre "Tu plan cambió"). Si el envío falla
       después de marcar, ese día no hay aviso (mejor que dos) y se cuenta en `failed`.
     - Límite conocido: con más de 60 personas (o si se acaba el tiempo), siempre quedan fuera las mismas (orden por
       `user_id`). Revisar en la fase 5 si hay más usuarios.
     - La hora es la de Chile: alguien en otra zona horaria lo recibiría a otra hora local.
     - `lib/cron-auth.ts`: `isCronAuthorized`, reutilizable por futuras tareas.
     - El registro solo guarda conteos (personas, avisadas, saltadas, fallidas), sin datos personales.
4. **Sin modo sin conexión:** el service worker no guarda nada en caché.
5. **Hook (práctica de la fase):** `.claude/hooks/check-edit.mjs` corre el lint del archivo editado (si es de
   `apps/web`) y el typecheck del monorepo después de cada edición. No bloquea: los errores le llegan a Claude como
   `additionalContext` (JSON en stdout). Antes solo quedaban en el registro.
   - Corrige un error del hook anterior: `pnpm -s typecheck` escondía la salida de `tsc`.
   - Corre sin shell (`execFileSync` con argumentos): un nombre de archivo raro no puede ejecutar comandos.
   - Usa `CLAUDE_PROJECT_DIR` como raíz.
   - Pendiente, para que lo decida el dueño: en `.claude/settings.json`, usar `"$CLAUDE_PROJECT_DIR/..."` en el comando
     y un `timeout`, por si la sesión cambia de carpeta.

## Consecuencias
- En iPhone hay que instalar la app (y volver a iniciar sesión una vez) para recibir avisos.
- La hora del aviso de la mañana no es exacta: puede caer en cualquier momento dentro de la hora programada.
- Sin conexión, la app no abre: decisión consciente; se puede revisar más adelante.
