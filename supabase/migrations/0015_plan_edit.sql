-- 0015 · Edición del plan (ADR 0017 §5, ADR 0018)
-- 1. planned_sessions.edited_by_user: la sesión es tuya (el motor la conserva al replanificar).
-- 2. weekly_plans.target_days_adjust: ajuste de la meta de días de esa semana (quitar "un día menos" / agregar extra).
-- 3. save_week_plan: misma firma (la versión anterior de la app sigue funcionando durante el deploy);
--    ahora guarda edited_by_user y copia el ajuste de la semana a la versión nueva.
-- 4. edit_week_plan: guarda una edición tuya de forma atómica (solo service_role; la valida el servidor con
--    @coach/core y aquí se defiende de nuevo).
begin;

-- ─────────────────────────────────────────────────────────────
-- 1 y 2. Columnas nuevas
-- ─────────────────────────────────────────────────────────────
alter table public.planned_sessions
  add column edited_by_user boolean not null default false;

-- El servidor lo guarda ya acotado (meta del perfil + ajuste entre 0 y 7); aquí solo un rango sano.
alter table public.weekly_plans
  add column target_days_adjust smallint not null default 0 check (target_days_adjust between -7 and 7);

-- ─────────────────────────────────────────────────────────────
-- 3. save_week_plan: igual que en 0014, más edited_by_user y el ajuste de la semana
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

  select id, version, target_days_adjust into old_plan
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

  -- El ajuste de la semana lo decides tú al editar (edit_week_plan): replanificar lo conserva.
  insert into public.weekly_plans (user_id, week_start, version, is_current, target_minutes, target_load, rationale, target_days_adjust)
  values (p_user, p_week_start, coalesce(old_plan.version, 0) + 1, true, p_target_minutes, p_target_load, p_rationale,
          coalesce(old_plan.target_days_adjust, 0))
  returning id into new_id;

  for x in select * from jsonb_array_elements(p_sessions) loop
    insert into public.planned_sessions (plan_id, date, sport_id, duration_min, intensity, status, purpose, edited_by_user)
    values (
      new_id,
      (x ->> 'date')::date,
      x ->> 'sportId',
      (x ->> 'durationMin')::int,
      (x ->> 'intensity')::public.intensity_level,
      (x ->> 'status')::public.session_status,
      nullif(x ->> 'purpose', ''),
      coalesce((x ->> 'editedByUser')::boolean, false)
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
-- 4. edit_week_plan: una edición tuya, en una transacción
--    p_expected_statuses: { id de sesión: estado } de TODAS las sesiones del plan que leyó el servidor. Un check-in
--      (complete_session / set_session_status) cambia el estado sin cambiar el plan: si algo difiere, no se pisa.
--    p_sessions: la semana completa después de editar. Cada sesión puede traer:
--      sourceId  → la sesión de la versión anterior (sus registros pasan a la nueva);
--      log       → 'write': su registro por toque debe decir lo que hiciste. Si ya existe, se corrigen solo los
--                  campos de logFields (así no se pierde la duración real que registraste); si no, se crea.
--                  'clear': se borra su registro por toque (ya no está hecha). Nada: no se toca.
--    p_warnings: advertencias nuevas de esta edición; cada regla debe estar en p_accepted_rules (ADR 0017 §3).
--      Quedan registradas en plan_changes.
-- ─────────────────────────────────────────────────────────────
create or replace function public.edit_week_plan(
  p_user uuid,
  p_week_start date,
  p_expected_plan uuid,
  p_expected_statuses jsonb,
  p_sessions jsonb,
  p_target_days_adjust int,
  p_target_load int,
  p_rationale text,
  p_warnings jsonb,
  p_accepted_rules text[]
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
  today date;
  log_id uuid;
  fields jsonb;
  x jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text || p_week_start::text));

  -- Solo la semana actual: las anteriores quedan cerradas (ADR 0018 §1), igual que el check-in.
  today := public.user_today(p_user);
  if p_week_start <> today - ((extract(isodow from today)::int + 6) % 7) then
    raise exception 'week closed';
  end if;

  select id, version, target_minutes into old_plan
  from public.weekly_plans
  where user_id = p_user and week_start = p_week_start and is_current;

  -- Solo se edita el plan que viste: si cambió (otra pestaña, una replanificación), no se pisa.
  if not found or old_plan.id is distinct from p_expected_plan then
    raise exception 'plan_changed';
  end if;
  -- …ni si un check-in cambió el estado de alguna sesión después de leerlo.
  if jsonb_typeof(p_expected_statuses) is distinct from 'object'
     or (select count(*) from jsonb_object_keys(p_expected_statuses))
        <> (select count(*) from public.planned_sessions where plan_id = old_plan.id)
     or exists (
       select 1 from public.planned_sessions ps
       where ps.plan_id = old_plan.id and (p_expected_statuses ->> ps.id::text) is distinct from ps.status::text
     ) then
    raise exception 'plan_changed';
  end if;

  if jsonb_typeof(p_sessions) is distinct from 'array' then
    raise exception 'invalid sessions';
  end if;
  if p_target_days_adjust is null or p_target_days_adjust < -7 or p_target_days_adjust > 7 then
    raise exception 'invalid target adjust';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_warnings, '[]'::jsonb)) w
    where not ((w ->> 'rule') = any (coalesce(p_accepted_rules, '{}')))
  ) then
    raise exception 'warnings_not_accepted';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) s
    where (s ->> 'date')::date < p_week_start or (s ->> 'date')::date >= p_week_start + 7
  ) then
    raise exception 'session outside week';
  end if;
  -- Ninguna sesión futura queda hecha (ADR 0018 §1).
  if exists (
    select 1 from jsonb_array_elements(p_sessions) s
    where s ->> 'status' = 'done' and (s ->> 'date')::date > today
  ) then
    raise exception 'session is in the future';
  end if;

  -- Una sesión con registro por toque no se puede descartar: su registro quedaría colgando de un plan viejo.
  if exists (
    select 1
    from public.planned_sessions ps
    join public.session_logs l on l.planned_session_id = ps.id and l.source = 'tap' and l.user_id = p_user
    where ps.plan_id = old_plan.id
      and not exists (select 1 from jsonb_array_elements(p_sessions) s where s ->> 'sourceId' = ps.id::text)
  ) then
    raise exception 'session with log dropped';
  end if;

  update public.weekly_plans set is_current = false where id = old_plan.id;

  insert into public.weekly_plans (user_id, week_start, version, is_current, target_minutes, target_load, rationale, target_days_adjust)
  values (p_user, p_week_start, old_plan.version + 1, true, old_plan.target_minutes, p_target_load, p_rationale, p_target_days_adjust)
  returning id into new_id;

  for x in select * from jsonb_array_elements(p_sessions) loop
    insert into public.planned_sessions (plan_id, date, sport_id, duration_min, intensity, status, purpose, edited_by_user)
    values (
      new_id,
      (x ->> 'date')::date,
      x ->> 'sportId',
      (x ->> 'durationMin')::int,
      (x ->> 'intensity')::public.intensity_level,
      (x ->> 'status')::public.session_status,
      nullif(x ->> 'purpose', ''),
      coalesce((x ->> 'editedByUser')::boolean, false)
    )
    returning id into new_session_id;

    if x ? 'sourceId' then
      -- La sesión debe ser de la versión que se está editando (no de otro plan ni de otro usuario).
      if not exists (
        select 1 from public.planned_sessions where id = (x ->> 'sourceId')::uuid and plan_id = old_plan.id
      ) then
        raise exception 'unknown session';
      end if;
      update public.session_logs
      set planned_session_id = new_session_id
      where planned_session_id = (x ->> 'sourceId')::uuid and user_id = p_user;
    end if;

    if x ->> 'log' = 'write' then
      if x ->> 'status' <> 'done' then
        raise exception 'log for a session not done';
      end if;
      fields := coalesce(x -> 'logFields', '[]'::jsonb);
      select id into log_id
      from public.session_logs
      where planned_session_id = new_session_id and source = 'tap' and user_id = p_user
      limit 1;
      if log_id is null then
        insert into public.session_logs (user_id, planned_session_id, date, sport_id, duration_min, intensity, source)
        values (p_user, new_session_id, (x ->> 'date')::date, x ->> 'sportId', (x ->> 'durationMin')::int,
                (x ->> 'intensity')::public.intensity_level, 'tap');
      else
        -- Solo lo que corregiste. En el mismo update (el check session_logs_speed_plausible se evalúa por fila):
        -- la distancia queda solo si sigue siendo natación y es coherente con la duración nueva.
        update public.session_logs l set
          date = case when fields ? 'date' then (x ->> 'date')::date else l.date end,
          sport_id = v.sport_id,
          duration_min = v.duration_min,
          intensity = case when fields ? 'intensity' then (x ->> 'intensity')::public.intensity_level else l.intensity end,
          distance_m = case when v.sport_id = 'swimming' and l.distance_m <= v.duration_min * 130 then l.distance_m end
        from (
          select
            case when fields ? 'sportId' then x ->> 'sportId' else l0.sport_id end as sport_id,
            case when fields ? 'durationMin' then (x ->> 'durationMin')::int else l0.duration_min end as duration_min
          from public.session_logs l0 where l0.id = log_id
        ) v
        where l.id = log_id;
      end if;
    elsif x ->> 'log' = 'clear' then
      delete from public.session_logs where planned_session_id = new_session_id and source = 'tap' and user_id = p_user;
    end if;
  end loop;

  insert into public.plan_changes (user_id, from_plan_id, to_plan_id, trigger, explanation, after)
  values (p_user, old_plan.id, new_id, 'user_edit', p_rationale,
          jsonb_build_object('acceptedWarnings', coalesce(p_warnings, '[]'::jsonb)));

  return new_id;
end;
$$;

revoke execute on function public.edit_week_plan(uuid, date, uuid, jsonb, jsonb, int, int, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.edit_week_plan(uuid, date, uuid, jsonb, jsonb, int, int, text, jsonb, text[]) to service_role;

commit;
