-- 0024 · Registrar también la semana anterior (ADR 0035)
-- Las tres funciones quedan igual que antes, salvo el límite: aceptan la semana actual y la anterior.
-- 1. set_session_status (0013): marcar hecha o no hecha.
-- 2. complete_session (0021): registrar con detalle.
-- 3. edit_week_plan (0019): agregar o corregir una sesión.
-- No toca datos ni permisos. Orden de deploy: la app nueva funciona sin esta migración; solo que registrar algo de la
-- semana anterior responde que no se pudo guardar hasta correrla.
begin;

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

  select * into s from public.lock_current_session(p_session, uid);
  today := public.user_today(uid);
  week_start := today - ((extract(isodow from today)::int + 6) % 7);
  if s.status = 'moved' then
    raise exception 'session was moved';
  end if;
  -- Hasta la semana anterior (ADR 0035).
  if s.date < week_start - 7 then
    raise exception 'session is from a past week';
  end if;
  if p_status = 'done' and s.date > today then
    raise exception 'session is in the future';
  end if;

  if p_status = 'done' then
    if not exists (select 1 from public.session_logs where planned_session_id = s.id and source = 'tap' and user_id = uid) then
      insert into public.session_logs (user_id, planned_session_id, date, sport_id, duration_min, intensity, source)
      values (uid, s.id, s.date, s.sport_id, s.duration_min, s.intensity, 'tap');
    end if;
  else
    delete from public.session_logs where planned_session_id = s.id and source = 'tap' and user_id = uid;
  end if;

  update public.planned_sessions set status = p_status::public.session_status where id = s.id;
end;
$$;
revoke execute on function public.set_session_status(uuid, text) from public, anon;
grant execute on function public.set_session_status(uuid, text) to authenticated;

create or replace function public.complete_session(
  p_session uuid,
  p_duration int,
  p_distance int default null,
  p_intensity text default null,
  p_elevation int default null,
  p_route_name text default null,
  p_sport text default null,
  p_exercises jsonb default null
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
  done_sport text;
  alt_sport text;
  kept jsonb;
  new_log uuid;
  route text := nullif(btrim(regexp_replace(coalesce(p_route_name, ''), '\s+', ' ', 'g')), '');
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
  -- Fútbol con plan B (ADR 0021): registras lo que hiciste, el deporte de la sesión o su plan B; ningún otro.
  select p.alt_sport_id into alt_sport from public.planned_sessions p where p.id = s.id;
  if p_sport is not null and p_sport <> s.sport_id and p_sport is distinct from alt_sport then
    raise exception 'invalid sport';
  end if;
  done_sport := coalesce(p_sport, s.sport_id);
  if s.status = 'moved' then
    raise exception 'session was moved';
  end if;
  -- Hasta la semana anterior (ADR 0035).
  if s.date < week_start - 7 then
    raise exception 'session is from a past week';
  end if;
  if s.date > today then
    raise exception 'session is in the future';
  end if;
  -- Distancia y desnivel según el deporte de la sesión (mismos límites que el check de la tabla).
  if not public.log_distance_ok(done_sport, p_distance, p_duration) then
    raise exception 'invalid distance';
  end if;
  if p_elevation is not null and (
    done_sport <> 'hiking' or p_elevation < 0 or p_elevation > 9000 or (p_distance is not null and p_elevation > p_distance)
  ) then
    raise exception 'invalid elevation';
  end if;
  if route is not null and (done_sport <> 'hiking' or char_length(route) > 60) then
    raise exception 'invalid route name';
  end if;

  -- Ejercicios (0021): solo en gimnasio. Sin p_exercises, al corregir un registro de gimnasio se conservan los que tenía
  -- (el registro se borra y se vuelve a crear, y sus filas se irían con él).
  if p_exercises is not null and done_sport <> 'gym' then
    raise exception 'invalid exercises';
  end if;
  if done_sport = 'gym' and p_exercises is null then
    select coalesce(jsonb_agg(jsonb_build_object('exercise', e.exercise, 'sets', e.sets, 'reps', e.reps, 'kg', e.kg) order by e.position), '[]'::jsonb)
      into kept
      from public.log_exercises e
      join public.session_logs l on l.id = e.log_id
     where l.planned_session_id = s.id and l.source = 'tap' and l.user_id = uid;
  end if;

  delete from public.session_logs where planned_session_id = s.id and source = 'tap' and user_id = uid;
  insert into public.session_logs (user_id, planned_session_id, date, sport_id, duration_min, distance_m, elevation_gain_m, route_name, intensity, source)
  values (uid, s.id, s.date, done_sport, p_duration, p_distance, p_elevation, route, p_intensity::public.intensity_level, 'tap')
  returning id into new_log;

  if done_sport = 'gym' then
    perform public.write_log_exercises(new_log, uid, coalesce(p_exercises, kept));
  end if;

  update public.planned_sessions set status = 'done' where id = s.id;
end;
$$;
revoke execute on function public.complete_session(uuid, int, int, text, int, text, text, jsonb) from public, anon;
grant execute on function public.complete_session(uuid, int, int, text, int, text, text, jsonb) to authenticated;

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

  -- La semana actual o la anterior (ADR 0035), igual que el check-in. Las de más atrás quedan cerradas.
  today := public.user_today(p_user);
  if p_week_start not in (
    today - ((extract(isodow from today)::int + 6) % 7),
    today - ((extract(isodow from today)::int + 6) % 7) - 7
  ) then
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
    insert into public.planned_sessions (plan_id, date, sport_id, duration_min, intensity, status, purpose, reasons, alt_sport_id, alt_duration_min, edited_by_user)
    values (
      new_id,
      (x ->> 'date')::date,
      x ->> 'sportId',
      (x ->> 'durationMin')::int,
      (x ->> 'intensity')::public.intensity_level,
      (x ->> 'status')::public.session_status,
      nullif(x ->> 'purpose', ''),
      -- Una sesión editada por el usuario es suya: nunca guarda razones del motor (ADR 0021).
      case when jsonb_typeof(x -> 'reasons') = 'array' and not coalesce((x ->> 'editedByUser')::boolean, false) then x -> 'reasons' end,
      nullif(x #>> '{alt,sportId}', ''),
      (x #>> '{alt,durationMin}')::int,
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
          end,
          route_name = case when v.sport_id = 'hiking' then l.route_name end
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
