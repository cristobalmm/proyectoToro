-- Permisos explícitos por tabla (ADR 0008, punto 9).
--
-- Contexto: si el proyecto de Supabase no expone automáticamente las tablas nuevas a la API,
-- las tablas quedan SIN permisos para los roles de la app y todo falla con
-- "permission denied for table ...". No dependemos de esa configuración: cada permiso se declara aquí.
--
-- Dos capas, ambas necesarias:
--   GRANT  = qué OPERACIONES puede hacer un rol sobre la tabla (leer, insertar, …).
--   RLS    = sobre qué FILAS (0005). Un GRANT sin RLS expondría todo; RLS sin GRANT no deja hacer nada.

grant usage on schema public to anon, authenticated, service_role;

-- Catálogo público
grant select on sports to anon, authenticated;

-- Perfil: leer y actualizar el propio (RLS limita a su fila). Lo crea el trigger.
grant select, update on profiles to authenticated;

-- Datos que el usuario maneja directamente (RLS: solo sus filas)
grant select, insert, update, delete on
  user_sports, availability, session_logs, push_subscriptions,
  calendar_events, calendar_rules, context_overrides
to authenticated;

-- Escritos solo por el servidor: el usuario solo lee los suyos (RLS)
grant select on
  weekly_plans, planned_sessions, plan_changes, agent_runs, achievements, session_feedback
to authenticated;

-- calendar_connections ya tiene permisos por columna en 0005 (sin el secreto): no se toca.

-- Columnas identity (bigint generated) usan secuencias internas
grant usage, select on all sequences in schema public to authenticated;

-- El servidor (secret key → rol service_role) salta RLS, pero igual necesita GRANT.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
