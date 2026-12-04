# ADR 0010 — Escrituras de varias tablas: Server Action + función SQL transaccional

**Estado:** Aceptado

## Contexto
La configuración inicial escribe en tres tablas (`profiles`, `user_sports`, `availability`).
Con llamadas separadas desde la app, un fallo a mitad de camino deja datos a medias
(por ejemplo, deportes borrados y los nuevos sin insertar). Supabase JS no ofrece transacciones.

## Decisión
1. **Server Action** (`app/configuracion/actions.ts`): lee el formulario como datos no confiables,
   verifica sesión, valida con `validateSetup()` de `@coach/core` (las mismas reglas que el formulario
   muestra en vivo) y llama a la función SQL.
2. **Función SQL `save_setup()`** (migración `0007`): hace todo en **una transacción**
   (si algo falla, no queda nada a medias), bloquea la fila del perfil para serializar guardados
   simultáneos y usa `auth.uid()`, nunca un id recibido por parámetro.
3. **`security invoker`**: la función corre con los permisos del usuario, así que RLS sigue
   aplicando. No hace falta saltarse la seguridad para esta operación.
4. **Defensa en la base**: como la función se puede llamar directo con la *publishable key*,
   repite las reglas esenciales (al menos un deporte y una franja, duración obligatoria,
   solo franjas conocidas) y hay `check` de rangos en las tablas.

## Por qué es aceptable que el usuario pueda llamar la función directo
Solo puede afectar **sus propios** datos de configuración, y las reglas esenciales se cumplen igual.
Esto es distinto de los planes (ADR 0008): un plan que se salta `validatePlan()` podría proponer
cargas peligrosas, por eso los planes solo los escribe el servidor con la *secret key*.

## Consecuencias
- Este es el patrón para futuras escrituras de varias tablas iniciadas por el usuario.
- `save_setup` reemplaza **toda** la disponibilidad. Hoy solo existen las franjas canónicas
  (mañana, tarde, noche). Si en el futuro se agregan horarios de otro origen, habrá que marcar
  el origen (`source`) y borrar solo los de la configuración.
