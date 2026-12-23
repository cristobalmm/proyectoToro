# ADR 0032 — Parche a React dentro de Next 15 ("Guardando…" pegado)

Fecha: 22 dic 2026 · Estado: reemplazada por el ADR 0033 (el parche se quitó al subir a Next 16)

## Contexto
A veces, al registrar una sesión, la hoja se quedaba en "Guardando…" para siempre. El registro sí quedaba guardado y el
navegador recibía la respuesta completa. En la base local pasaba cerca de 1 de cada 7 veces, en el primer registro tras arrancar el servidor.

La causa está en el React que trae Next 15. Cuando los datos llegan mientras React está dibujando, `pingSuspendedRoot` descarta el
aviso y la pantalla no se actualiza hasta que otra cosa la mueva. Puede afectar a cualquier pantalla, no solo a esa hoja.

## Decisión
Un parche de `pnpm` (`patches/next@15.5.29.patch`) que anota el aviso en vez de perderlo. Es el mismo cambio que ya trae el
React de Next 16.5.3; la última versión de la línea 15 (15.5.31) todavía no lo tiene.

Medido en la base local: con una marca temporal, 46 de 46 registros terminaron bien y en 7 ocurrió el caso que antes dejaba la
pantalla pegada. Con el parche final, 47 de 47.

**Cuándo se quita:** al subir a Next 16. Si se cambia la versión de Next 15, `pnpm install` falla hasta rehacer o quitar el parche;
antes de quitarlo, revisar que `pingSuspendedRoot` ya lo corrige.

## Alternativas descartadas
- **Subir ahora a Next 16:** es el arreglo definitivo, pero es una versión mayor que toca toda la app. Mejor como un paso propio.
- **Forzar una actualización desde la hoja mientras guarda:** destraba solo esa hoja y deja el error en las demás.
