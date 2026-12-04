-- Fase 1a: seguridad por usuario (RLS) y perfil automático al registrarse. Ver ADR 0008.
--
-- Regla general: cada usuario solo puede ver y modificar SUS filas.
-- `(select auth.uid())` en vez de `auth.uid()` es la forma recomendada por Supabase:
-- se evalúa una vez por consulta y no una vez por fila.

-- ─────────────────────────────────────────────────────────────
-- 1. Activar RLS en TODAS las tablas.
--    Con RLS activo y sin políticas, nadie puede leer ni escribir nada:
--    las políticas de abajo abren solo lo necesario.
-- ─────────────────────────────────────────────────────────────
alter table profiles             enable row level security;
alter table sports               enable row level security;
alter table user_sports          enable row level security;
alter table availability         enable row level security;
alter table weekly_plans         enable row level security;
alter table planned_sessions     enable row level security;
alter table session_logs         enable row level security;
alter table plan_changes         enable row level security;
alter table agent_runs           enable row level security;
alter table push_subscriptions   enable row level security;
alter table calendar_connections enable row level security;
alter table calendar_events      enable row level security;
alter table calendar_rules       enable row level security;
alter table achievements         enable row level security;
alter table session_feedback     enable row level security;
alter table context_overrides    enable row level security;

-- ─────────────────────────────────────────────────────────────
-- 2. Catálogo público: cualquiera puede leer los deportes, nadie puede editarlos
--    desde la app (se editan con migraciones).
-- ─────────────────────────────────────────────────────────────
create policy "sports are readable by everyone"
  on sports for select
  to anon, authenticated
  using (true);

-- ─────────────────────────────────────────────────────────────
-- 3. Perfil: el id del perfil ES el id del usuario.
--    No hay política de insert: el perfil lo crea el trigger del punto 6.
-- ─────────────────────────────────────────────────────────────
create policy "users read own profile"
  on profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "users update own profile"
  on profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────────
-- 4. Tablas con columna user_id que el usuario maneja directamente:
--    acceso completo, pero solo a sus filas.
-- ─────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'user_sports', 'availability', 'session_logs',
    'push_subscriptions', 'calendar_connections',
    'calendar_rules', 'context_overrides'
  ]
  loop
    execute format(
      'create policy "users manage own rows" on %I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 5. Tablas que escribe SOLO el servidor (con la secret key, que salta RLS):
--    auditoría del agente, cambios de plan y logros. El usuario solo las lee.
--    Así nadie puede "regalarse" un logro o falsear el historial desde el navegador.
-- ─────────────────────────────────────────────────────────────
create policy "users read own plan changes"
  on plan_changes for select to authenticated
  using (user_id = (select auth.uid()));

create policy "users read own agent runs"
  on agent_runs for select to authenticated
  using (user_id = (select auth.uid()));

create policy "users read own achievements"
  on achievements for select to authenticated
  using (user_id = (select auth.uid()));

-- Planes: SOLO el servidor los escribe, después de pasar validatePlan() (regla de CLAUDE.md).
-- Si el navegador pudiera escribirlos, cualquiera se saltaría el motor de reglas.
create policy "users read own plans"
  on weekly_plans for select to authenticated
  using (user_id = (select auth.uid()));

-- Tablas sin user_id propio: se protegen a través de su "dueña".
create policy "users read sessions of own plans"
  on planned_sessions for select to authenticated
  using (exists (
    select 1 from weekly_plans p
    where p.id = planned_sessions.plan_id and p.user_id = (select auth.uid())
  ));

-- Eventos de calendario: además de ser propios, deben colgar de una conexión PROPIA.
-- (RLS no se aplica al revisar claves foráneas: sin esto, se podría apuntar a una conexión ajena.)
create policy "users manage own calendar events"
  on calendar_events for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (connection_id is null or exists (
      select 1 from calendar_connections c
      where c.id = calendar_events.connection_id and c.user_id = (select auth.uid())
    ))
  );

create policy "users read feedback of own sessions"
  on session_feedback for select to authenticated
  using (exists (
    select 1 from session_logs l
    where l.id = session_feedback.session_log_id and l.user_id = (select auth.uid())
  ));

-- ─────────────────────────────────────────────────────────────
-- 5b. Secretos: el enlace .ics o token cifrado nunca se lee desde el navegador,
--     ni siquiera el dueño. Solo el servidor (secret key) lo usa.
-- ─────────────────────────────────────────────────────────────
--     Ojo: revocar solo la columna NO basta si existe permiso sobre la tabla completa
--     (Supabase lo da por defecto). Por eso se revoca la tabla y se vuelve a dar
--     permiso columna por columna, sin encrypted_secret.
revoke select, insert, update on calendar_connections from anon, authenticated;
grant select (id, user_id, provider, label, default_category, selected_calendar_ids, last_synced_at)
  on calendar_connections to authenticated;
-- Sin grant de insert: la conexión (que incluye el secreto) la crea solo el servidor.
grant update (label, default_category, selected_calendar_ids)
  on calendar_connections to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 6. Perfil automático: al registrarse un usuario en Supabase Auth,
--    se crea su fila en profiles con un nombre a partir del correo.
--    `security definer` permite escribir en profiles aunque el usuario aún no tenga sesión;
--    `search_path = ''` evita que alguien secuestre la función con objetos homónimos.
-- ─────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', nullif(split_part(new.email, '@', 1), ''), 'Usuario'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Usuarios que ya existían antes de esta migración (por ejemplo, de pruebas) también reciben perfil.
insert into public.profiles (id, display_name)
select id, coalesce(nullif(split_part(email, '@', 1), ''), 'Usuario')
from auth.users
on conflict (id) do nothing;
