-- 0016 · Deportes nuevos: catálogo y energía (ADR 0019)
-- 1. Catálogo: fútbol (cancha + compañeros), trekking, gimnasio. Trote y peso corporal ya existían.
-- 2. Instalaciones de "Fuera de casa": se suman cancha de fútbol (`field`) y gimnasio (`gym`).
-- 3. Registros: distancia en trote y trekking (no solo natación), desnivel en trekking.
--    log_distance_ok: un solo lugar para "¿esta distancia es plausible para este deporte y este tiempo?"
--    (lo usan el check de la tabla y las funciones; los límites son los de @coach/core: distancePlausible).
-- 4. complete_session: acepta desnivel (parámetro nuevo con valor por defecto: la versión anterior de la app sigue
--    funcionando durante el deploy) y valida distancia y desnivel por deporte.
-- 5. edit_week_plan: misma firma; al corregir un registro, la distancia y el desnivel se conservan solo si siguen
--    siendo plausibles para el deporte nuevo.
--
-- Antes de aplicar, verificar que ningún registro existente viole los límites nuevos (debe dar 0):
--   select count(*) from session_logs
--   where distance_m is not null and not public.log_distance_ok(sport_id, distance_m, duration_min);
-- (Si la función aún no existe, la misma condición: distancia en un deporte que no sea natación, o natación con más de
--  50 km o más rápida que 130 m/min.) Si da más de 0, la migración se detiene sola con un mensaje (ver paso 3).
-- Orden de deploy: primero esta migración y después la web (la web nueva envía distancia de trote y trekking).
begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Catálogo
-- ─────────────────────────────────────────────────────────────
insert into public.sports (id, name, metric_unit, default_duration_min, requirements) values
  ('football', 'Fútbol',   null, 90,  '{field,partner}'),
  ('hiking',   'Trekking', 'km', 120, '{}'),
  ('gym',      'Gimnasio', null, 60,  '{gym}')
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 2. Instalaciones conocidas
-- ─────────────────────────────────────────────────────────────
alter table public.context_overrides drop constraint context_overrides_facilities_known;
alter table public.context_overrides
  add constraint context_overrides_facilities_known
  check (available_facilities is null or available_facilities <@ array['pool', 'court', 'field', 'gym']::text[]);

-- ─────────────────────────────────────────────────────────────
-- 3. Distancia por deporte y desnivel
-- ─────────────────────────────────────────────────────────────
-- Natación: ≤ 130 m/min (récord mundial ≈ 46 s/100 m) y ≤ 50 km. Trote: ≤ 25 km/h y ≤ 100 km.
-- Trekking: ≤ 15 km/h y ≤ 100 km. Otros deportes: sin distancia. (km/h ≤ X  ⇔  m × 60 ≤ X × 1000 × min)
-- Ojo: un check con una función IMMUTABLE no vuelve a validar filas antiguas si la función cambia; cambiar estos
-- límites exige recrear el constraint session_logs_distance_plausible.
create or replace function public.log_distance_ok(p_sport text, p_distance int, p_duration int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_distance is null or (
    p_distance >= 1 and p_duration >= 1 and case p_sport
      when 'swimming' then p_distance <= 50000 and p_distance <= p_duration * 130
      when 'running'  then p_distance <= 100000 and p_distance::bigint * 60 <= p_duration::bigint * 25000
      when 'hiking'   then p_distance <= 100000 and p_distance::bigint * 60 <= p_duration::bigint * 15000
      else false
    end
  )
$$;
-- Solo la usan los checks y las funciones de la base (ADR 0008): no se expone como /rpc.
revoke execute on function public.log_distance_ok(text, int, int) from public, anon, authenticated;
grant execute on function public.log_distance_ok(text, int, int) to service_role;

-- Si algún registro existente no cumple los límites nuevos, se detiene aquí con un mensaje claro (nada queda a medias).
do $$
declare
  n int;
begin
  select count(*) into n from public.session_logs
  where distance_m is not null and not public.log_distance_ok(sport_id, distance_m, duration_min);
  if n > 0 then
    raise exception 'Hay % registro(s) con una distancia que no calza con su deporte. Revísalos antes de aplicar 0016.', n;
  end if;
end;
$$;

-- El tope de 50 km de 0013 era para todos los deportes; ahora log_distance_ok pone el tope de cada uno.
alter table public.session_logs drop constraint session_logs_distance_positive;
alter table public.session_logs drop constraint session_logs_speed_plausible;
alter table public.session_logs
  add constraint session_logs_distance_plausible check (public.log_distance_ok(sport_id, distance_m, duration_min));

alter table public.session_logs add column elevation_gain_m int;
alter table public.session_logs
  add constraint session_logs_elevation_plausible check (
    elevation_gain_m is null or (
      sport_id = 'hiking' and elevation_gain_m between 0 and 9000 and (distance_m is null or elevation_gain_m <= distance_m)
    )
  );

-- ─────────────────────────────────────────────────────────────
-- 4. complete_session con desnivel (reemplaza la de 0013)
-- ─────────────────────────────────────────────────────────────
drop function public.complete_session(uuid, int, int, text);

create function public.complete_session(
  p_session uuid,
  p_duration int,
  p_distance int default null,
  p_intensity text default null,
  p_elevation int default null
) returns void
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
  if p_duration is null or p_duration < 1 or p_duration > 600 then
    raise exception 'invalid duration';
  end if;
  if p_intensity is not null and p_intensity not in ('easy', 'moderate', 'hard') then
    raise exception 'invalid intensity';
  end if;

  select * into s from public.lock_current_session(p_session, uid);
  today := public.user_today(uid);
  week_start := today - ((extract(isodow from today)::int + 6) % 7);
  if s.status = 'moved' then
    raise exception 'session was moved';
  end if;
  if s.date < week_start then
    raise exception 'session is from a past week';
  end if;
  if s.date > today then
    raise exception 'session is in the future';
  end if;
  -- Distancia y desnivel según el deporte de la sesión (mismos límites que el check de la tabla).
  if not public.log_distance_ok(s.sport_id, p_distance, p_duration) then
    raise exception 'invalid distance';
  end if;
  if p_elevation is not null and (
    s.sport_id <> 'hiking' or p_elevation < 0 or p_elevation > 9000 or (p_distance is not null and p_elevation > p_distance)
  ) then
    raise exception 'invalid elevation';
  end if;

  delete from public.session_logs where planned_session_id = s.id and source = 'tap' and user_id = uid;
  insert into public.session_logs (user_id, planned_session_id, date, sport_id, duration_min, distance_m, elevation_gain_m, intensity, source)
  values (uid, s.id, s.date, s.sport_id, p_duration, p_distance, p_elevation, p_intensity::public.intensity_level, 'tap');

  update public.planned_sessions set status = 'done' where id = s.id;
end;
$$;
revoke execute on function public.complete_session(uuid, int, int, text, int) from public, anon;
grant execute on function public.complete_session(uuid, int, int, text, int) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5. edit_week_plan: igual que en 0015, con distancia y desnivel por deporte al corregir un registro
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
        -- Solo lo que corregiste. En el mismo update (los checks se evalúan por fila): la distancia queda solo si
        -- sigue siendo plausible para el deporte nuevo (public.log_distance_ok) y el desnivel solo en trekking.
        update public.session_logs l set
          date = case when fields ? 'date' then (x ->> 'date')::date else l.date end,
          sport_id = v.sport_id,
          duration_min = v.duration_min,
          intensity = case when fields ? 'intensity' then (x ->> 'intensity')::public.intensity_level else l.intensity end,
          distance_m = v.distance_m,
          elevation_gain_m = case
            when v.sport_id = 'hiking' and (v.distance_m is null or l.elevation_gain_m <= v.distance_m) then l.elevation_gain_m
          end
        from (
          select
            v0.sport_id,
            v0.duration_min,
            case when public.log_distance_ok(v0.sport_id, l0.distance_m, v0.duration_min) then l0.distance_m end as distance_m
          from public.session_logs l0
          cross join lateral (
            select
              case when fields ? 'sportId' then x ->> 'sportId' else l0.sport_id end as sport_id,
              case when fields ? 'durationMin' then (x ->> 'durationMin')::int else l0.duration_min end as duration_min
          ) v0
          where l0.id = log_id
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
