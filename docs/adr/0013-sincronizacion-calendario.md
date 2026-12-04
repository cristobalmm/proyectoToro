# ADR 0013 — Sincronización de calendarios .ics

**Estado:** Aceptado

## Contexto
La fase 2b lee los calendarios publicados de iCloud y Outlook (ADR 0003, 0012). El link es una llave,
el servidor descarga URLs que vienen del usuario, y el plan tiene que reaccionar a los cambios sin que
un calendario roto o lento deje la app inutilizable.

## Decisión
1. **Cuándo se lee**: al abrir la pantalla Hoy, solo si pasaron más de 3 h desde la última lectura.
   Descarga con un tiempo máximo total de 5 s. Un candado optimista (`last_attempt_at`) evita que dos
   pestañas lean el mismo calendario a la vez. Un cron diario se puede sumar después.
2. **Fallos**: se guardan un código (`last_error`, nunca la URL ni el contenido) y `fail_count`, y se reintenta
   después de 15 min, 1 h y luego cada 6 h. Un calendario que falla nunca bloquea la app.
3. **Seguridad del link**:
   - Se cifra con AES-256-GCM. La clave (`CALENDAR_ENCRYPTION_KEY`) vive solo en el servidor, y el id del
     usuario va como dato asociado: un secreto copiado a la fila de otro usuario no se puede descifrar.
   - Solo se aceptan hosts de iCloud (`pNN-caldav.icloud.com`) y Outlook, con https, sin puerto ni
     credenciales, y se revalida cada redirección (protección contra SSRF). Hay un límite de 3 MB.
4. **Qué se guarda** (privacidad, ADR 0003): instantes de inicio y fin, categoría y un HMAC del título.
   El título nunca se guarda ni se registra. Los eventos de día completo se guardan como medianoche UTC
   con fin exclusivo, y al leerlos se convierten a fecha local.
5. **Ventana**: del domingo anterior al fin de la semana siguiente. Borrar e insertar se hace en una sola
   transacción (`replace_calendar_events`) con el mismo criterio de solapamiento que usa el código, así los
   bordes son consistentes.
6. **Cambios → plan**: si cambió algo que toca el rango de hoy al lunes siguiente, se marca
   `profiles.calendar_changed_at`. `ensureWeekPlan` rehace el plan si esa marca es más nueva que el plan
   vigente. Si rehacerlo falla, se mantiene el plan anterior y se reintenta en la próxima carga: un cambio
   nunca se pierde.
7. **.ics**: se usa `ical.js` (Mozilla) para expandir repeticiones con sus excepciones. El tope de
   ocurrencias se cuenta solo dentro del rango. Las ocurrencias muy anteriores se saltan con un cálculo
   barato, y hay un tope de pasos por archivo: si se supera, el calendario se rechaza (`ics_too_complex`)
   en vez de truncarse en silencio. La lectura es CPU síncrona, así que estos topes protegen al servidor
   completo. Las zonas horarias de cada archivo se registran y se limpian en cada lectura, para que el
   archivo de un usuario no afecte a otro.

## Consecuencias
- La primera apertura después de 3 h puede tardar hasta unos 5 s más si un calendario está lento.
- Si se cambia `CALENDAR_ENCRYPTION_KEY`, hay que volver a pegar los links.
- Carrera conocida (ventana de milisegundos): si un cambio de calendario se confirma mientras otro proceso
  está rehaciendo el plan, ese cambio puede no aplicarse hasta el próximo cambio del calendario. Se puede
  cerrar guardando en el plan la marca de calendario que se usó (`calendar_seen_at`).
- Si rehacer el plan falla siempre (un bug del motor), se reintenta en cada carga sin espera creciente:
  se ve en los logs como `[plan] no se pudo replanificar`.

## Conectar calendarios (Ajustes → Calendarios)
- El servidor valida, revisa el límite (10) y el nombre repetido **antes** de salir a internet, prueba el link,
  lo cifra y lo guarda. El usuario no puede escribir conexiones directamente (no tiene permiso de insert).
- Al agregar o cambiar el tipo, se lee **solo** ese calendario y el plan se rehace de inmediato. Al quitarlo,
  sus eventos se borran en cascada y el plan se rehace sin descargar nada.
- Pendiente consciente: no hay límite de pruebas de link por usuario. Hoy la app es de un usuario; antes de
  abrirla a más personas, agregar un límite (por ejemplo 5 pruebas cada 10 min) para que nadie use el servidor
  para martillar iCloud u Outlook. El límite de 10 calendarios se revisa antes de insertar, no con una
  restricción en la base (dos envíos simultáneos podrían pasar a 11).
