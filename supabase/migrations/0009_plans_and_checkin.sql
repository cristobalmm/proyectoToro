-- Fase 1c: guardar planes (solo el servidor) y check-in de sesiones (el usuario). ADR 0011.

-- Un solo plan vigente por usuario y semana.
create unique index weekly_plans_one_current on weekly_plans (user_id, week_start) where is_current;

-- Un solo registro "por toque" por sesión planificada (evita duplicados con doble toque).
create unique index session_logs_one_tap_per_session
  on session_logs (planned_session_id) where source = 'tap' and planned_session_id is not null;

-- ─────────────────────────────────────────────────────────────
-- 0. Endurecer permisos existentes
-- ─────────────────────────────────────────────────────────────
-- La zona horaria decide qué es "hoy" (y qué se puede marcar como hecho): el usuario no la cambia
-- directo. Solo puede editar su nombre; meta y configuración pasan por save_setup.
revoke update on profiles from authenticated;
grant update (display_name, weekly_minutes_goal, setup_completed_at) on profiles to authenticated;

-- Un registro solo puede apuntar a una sesión planificada PROPIA (RLS no revisa claves foráneas).
drop policy "users manage own rows" on session_logs;
create policy "users manage own logs"
  on session_logs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (planned_session_id is null or exists (
      select 1 from planned_sessions ps
      join weekly_plans p on p.id = ps.plan_id
      where ps.id = session_logs.planned_session_id and p.user_id = (select auth.uid())
    ))
  );

-- "Hoy" para un usuario, en su zona horaria (con respaldo si la zona no es válida).
create or replace function public.user_today(p_user uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz text;
begin
  select timezone into tz from public.profiles where id = p_user;
  return (now() at time zone coalesce(tz, 'America/Santiago'))::date;
exception when others then
  return (now() at time zone 'America/Santiago')::date;
end;
$$;
revoke execute on function public.user_today(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 1. save_week_plan: guarda una nueva versión del plan de la semana, en UNA transacción.
--    Solo la ejecuta el servidor (service_role), DESPUÉS de validatePlan() en @coach/core.
--    - p_expected_plan: el plan vigente que el servidor leyó. Si cambió entre la lectura y el
--      guardado (ej. un check-in en otra pestaña), se rechaza y el servidor reintenta con datos frescos.
--    - Las sesiones que se conservan traen `sourceId` (su id anterior): sus registros se reenlazan por id.
-- ─────────────────────────────────────────────────────────────
create or replace function public.save_week_plan(
  p_user uuid,
  p_week_start date,
  p_target_minutes int,
  p_target_load int,
  p_rationale text,
  p_sessions jsonb,
  p_trigger text,
  p_expected_plan uuid,
  p_only_if_missing boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_plan record;
  new_id uuid;
  new_session_id uuid;
  x jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text || p_week_start::text));

  select id, version into old_plan
  from public.weekly_plans
  where user_id = p_user and week_start = p_week_start and is_current;

  if found and p_only_if_missing then
    return old_plan.id;
  end if;
  if old_plan.id is distinct from p_expected_plan then
    raise exception 'plan_changed';
  end if;

  -- Segunda defensa (la primera es validatePlan): todas las sesiones dentro de la semana.
  if exists (
    select 1 from jsonb_array_elements(p_sessions) s
    where (s ->> 'date')::date < p_week_start or (s ->> 'date')::date >= p_week_start + 7
  ) then
    raise exception 'session outside week';
  end if;

  if old_plan.id is not null then
    update public.weekly_plans set is_current = false where id = old_plan.id;
  end if;

  insert into public.weekly_plans (user_id, week_start, version, is_current, target_minutes, target_load, rationale)
  values (p_user, p_week_start, coalesce(old_plan.version, 0) + 1, true, p_target_minutes, p_target_load, p_rationale)
  returning id into new_id;

  for x in select * from jsonb_array_elements(p_sessions) loop
    insert into public.planned_sessions (plan_id, date, sport_id, duration_min, intensity, status)
    values (
      new_id,
      (x ->> 'date')::date,
      x ->> 'sportId',
      (x ->> 'durationMin')::int,
      (x ->> 'intensity')::public.intensity_level,
      (x ->> 'status')::public.session_status
    )
    returning id into new_session_id;

    if x ? 'sourceId' then
      update public.session_logs
      set planned_session_id = new_session_id
      where planned_session_id = (x ->> 'sourceId')::uuid and user_id = p_user;
    end if;
  end loop;

  insert into public.plan_changes (user_id, from_plan_id, to_plan_id, trigger, explanation)
  values (p_user, old_plan.id, new_id, p_trigger, p_rationale);

  return new_id;
end;
$$;

revoke execute on function public.save_week_plan(uuid, date, int, int, text, jsonb, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.save_week_plan(uuid, date, int, int, text, jsonb, text, uuid, boolean) to service_role;

-- ─────────────────────────────────────────────────────────────
-- 2. set_session_status: el usuario marca una sesión de SU plan vigente de ESTA semana como hecha,
--    no hecha o pendiente (deshacer). Solo cambia el estado y su registro "por toque"; nunca el plan.
--    `security definer` porque planned_sessions es de solo lectura para el usuario: por eso la función
--    verifica ella misma que la sesión le pertenece. Usa el mismo candado que save_week_plan.
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_session_status(p_session uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s record;
  today date;
  week_start date;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_status not in ('done', 'skipped', 'pending') then
    raise exception 'invalid status';
  end if;

  select ps.id, ps.date, ps.sport_id, ps.duration_min, ps.status, p.week_start into s
  from public.planned_sessions ps
  join public.weekly_plans p on p.id = ps.plan_id
  where ps.id = p_session and p.user_id = uid and p.is_current;
  if not found then
    raise exception 'session not found';
  end if;

  perform pg_advisory_xact_lock(hashtext(uid::text || s.week_start::text));

  today := public.user_today(uid);
  week_start := today - ((extract(isodow from today)::int + 6) % 7);

  if s.status = 'moved' then
    raise exception 'session was moved';
  end if;
  if s.date < week_start then
    raise exception 'session is from a past week';
  end if;
  if p_status = 'done' and s.date > today then
    raise exception 'session is in the future';
  end if;

  -- Solo se maneja el registro "por toque". Los registros de otras fuentes (chat, reloj)
  -- se gestionan por su propio camino (ADR 0011).
  delete from public.session_logs
  where planned_session_id = s.id and source = 'tap' and user_id = uid;

  if p_status = 'done' then
    insert into public.session_logs (user_id, planned_session_id, date, sport_id, duration_min, source)
    values (uid, s.id, s.date, s.sport_id, s.duration_min, 'tap');
  end if;

  update public.planned_sessions set status = p_status::public.session_status where id = s.id;
end;
$$;

revoke execute on function public.set_session_status(uuid, text) from public, anon;
grant execute on function public.set_session_status(uuid, text) to authenticated;
