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
3. **4c. Avisos diarios:**
   - una tarea de Vercel en la mañana: por cada persona con avisos, `ensureWeekPlan` y **un** aviso honesto ("cambió
     tu plan…" si replanificó; si no, la sesión de hoy);
   - protegida con `CRON_SECRET`;
   - se borran las suscripciones vencidas (404/410).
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
