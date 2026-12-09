-- 0014 · Motor de planes v2 (ADR 0017)
-- 1. profiles.focus_sport_id: el deporte donde quieres progresar más (opcional).
-- 2. planned_sessions.purpose: para qué sirve cada sesión (base, larga, exigente, recuperación).
-- 3. save_week_plan: misma firma; ahora también guarda `purpose`.
-- 4. save_setup_v2: guarda frecuencia y deporte foco en vez de la meta de minutos.
--    save_setup (v1) se mantiene para no romper la versión anterior de la app mientras se despliega;
--    se borrará en una migración posterior.
begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Deporte foco
-- ─────────────────────────────────────────────────────────────
alter table public.profiles
  add column focus_sport_id text references public.sports (id) on delete set null;

-- Lo necesita save_setup_v2 (security invoker). Un update directo podría dejar un foco que no está entre tus
-- deportes: el motor lo ignora (sin foco) y el formulario lo muestra como "Ninguno en particular".
grant update (focus_sport_id) on public.profiles to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2. Para qué es cada sesión (null en planes creados por v1)
-- ─────────────────────────────────────────────────────────────
alter table public.planned_sessions
  add column purpose text check (purpose in ('base', 'long', 'quality', 'recovery'));

-- ─────────────────────────────────────────────────────────────
-- 3. save_week_plan: igual que en 0009, más `purpose`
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

  -- Segunda defensa (la primera es validatePlanV2): todas las sesiones dentro de la semana.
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
    insert into public.planned_sessions (plan_id, date, sport_id, duration_min, intensity, status, purpose)
    values (
      new_id,
      (x ->> 'date')::date,
      x ->> 'sportId',
      (x ->> 'durationMin')::int,
      (x ->> 'intensity')::public.intensity_level,
      (x ->> 'status')::public.session_status,
      nullif(x ->> 'purpose', '')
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
-- 4. save_setup_v2: horarios (opciones), frecuencia y deporte foco
--    `security invoker`: corre con los permisos del usuario (RLS + GRANT de columnas).
-- ─────────────────────────────────────────────────────────────
create or replace function public.save_setup_v2(p_target_days int, p_focus text, p_sports jsonb, p_slots jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  -- Reglas esenciales (espejo de validateSetup)
  if p_target_days is null or p_target_days < 1 or p_target_days > 7 then
    raise exception 'setup: target days must be between 1 and 7';
  end if;
  -- `is distinct from`: con null, `<>` da null y no lanzaría el error (y se borrarían tus deportes sin insertar nada).
  if jsonb_typeof(p_sports) is distinct from 'array' or jsonb_array_length(p_sports) = 0 then
    raise exception 'setup: at least one sport is required';
  end if;
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots) = 0 then
    raise exception 'setup: at least one availability slot is required';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sports) s
    where jsonb_typeof(s -> 'typicalDurationMin') is distinct from 'number'
  ) then
    raise exception 'setup: every sport needs a duration';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_slots) a
    where (a ->> 'startTime', a ->> 'endTime') not in (('07:00', '12:00'), ('12:00', '18:00'), ('18:00', '22:00'))
  ) then
    raise exception 'setup: unknown time slot';
  end if;
  -- El foco, si viene, tiene que ser uno de los deportes elegidos.
  if p_focus is not null and not exists (
    select 1 from jsonb_array_elements(p_sports) s where s ->> 'sportId' = p_focus
  ) then
    raise exception 'setup: focus sport must be one of the chosen sports';
  end if;

  -- Serializa guardados simultáneos del mismo usuario (doble click, dos pestañas).
  perform 1 from public.profiles where id = uid for update;

  update public.profiles
  set target_days_per_week = p_target_days,
      focus_sport_id = p_focus,
      setup_completed_at = coalesce(setup_completed_at, now())
  where id = uid;

  delete from public.user_sports where user_id = uid;
  insert into public.user_sports (user_id, sport_id, typical_duration_min)
  select uid, s ->> 'sportId', (s ->> 'typicalDurationMin')::int
  from jsonb_array_elements(p_sports) as s;

  delete from public.availability where user_id = uid;
  insert into public.availability (user_id, weekday, start_time, end_time)
  select uid, (a ->> 'weekday')::smallint, (a ->> 'startTime')::time, (a ->> 'endTime')::time
  from jsonb_array_elements(p_slots) as a;
end;
$$;

revoke execute on function public.save_setup_v2(int, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_setup_v2(int, text, jsonb, jsonb) to authenticated;

commit;
