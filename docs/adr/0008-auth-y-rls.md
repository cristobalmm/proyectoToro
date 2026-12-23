# ADR 0008 — Login con link mágico y seguridad en la base de datos (RLS)

**Estado:** Aceptado

## Contexto
La app guarda datos personales (entrenamientos, horarios, calendario). La *publishable key*
de Supabase es pública por diseño: cualquiera que la tenga puede llamar a la API.
La seguridad no puede depender solo del código de la app.

## Decisión
1. ~~**Login con link mágico**~~ (reemplazado por Google, ver ADR 0009) (Supabase Auth, `signInWithOtp`): sin contraseñas que guardar,
   olvidar o filtrar. El link usa el flujo PKCE, así que se abre en el mismo navegador donde se pidió.
2. **Middleware** (`src/middleware.ts`; desde el ADR 0033, `src/proxy.ts`) en cada request: refresca la sesión y redirige a `/login`
   si no hay usuario. Públicas: `/login`, `/auth/*`, `/api/health`.
   Para decidir acceso se usa `getUser()` (valida el token con Supabase), nunca `getSession()`.
3. **RLS en todas las tablas** (migración `0005`). Tres niveles:
   | Tipo de tabla | Ejemplos | Permiso del usuario |
   |---|---|---|
   | Catálogo | `sports` | Leer (incluso sin sesión) |
   | Datos propios | `session_logs`, `availability`, `user_sports`, `context_overrides`… | Todo, solo sus filas |
   | Escritas por el servidor | `weekly_plans`, `planned_sessions`, `achievements`, `agent_runs`, `plan_changes`, `session_feedback` | Solo leer las suyas |
   Las escrituras del tercer grupo las hace el servidor con la *secret key*. Así nadie puede
   guardar un plan sin pasar por `validatePlan()`, regalarse un logro ni falsear el historial.
4. **Permisos por columna** para secretos: `calendar_connections.encrypted_secret` no se puede
   leer desde el navegador, ni siquiera por su dueño. Revocar solo la columna no basta si existe
   permiso sobre la tabla completa: se revoca la tabla y se da permiso columna por columna.
5. **Perfil automático**: un trigger `security definer` crea la fila en `profiles` al registrarse
   (con respaldo si no hay correo) y la migración crea perfiles para usuarios que ya existían.
6. **Las claves foráneas no pasan por RLS**: donde una fila puede apuntar a otra del usuario
   (ej. `calendar_events.connection_id`), la política exige que la referenciada sea propia.
7. **Falla cerrada en producción**: si faltan las variables de Supabase, el middleware responde 503
   en vez de dejar la app abierta sin login.
9. **Permisos (GRANT) explícitos** (migración `0008`): RLS decide *qué filas*, pero sin `GRANT`
   ningún rol puede operar sobre la tabla. No se depende de que Supabase los dé por defecto
   (depende de cómo se creó el proyecto): cada migración declara los suyos.
8. **Revisión independiente**: el subagente `code-reviewer` encontró que la primera versión dejaba
   escribir planes desde el navegador; se corrigió antes del merge.

## Verificación
La migración se probó en un Postgres de prueba con dos usuarios: cada uno ve solo sus filas,
no puede insertar a nombre del otro, no puede crearse logros y no puede leer el secreto.

## Consecuencias
- Toda tabla nueva DEBE, en la misma migración: activar RLS, definir políticas y dar los `GRANT`
  mínimos a `authenticated` (y `service_role`).
- Un bug en una consulta de la app no expone datos de otros usuarios: la base lo impide.
