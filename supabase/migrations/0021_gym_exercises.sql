-- 0021 — Ejercicios del gimnasio (ADR 0019, paso 4).
-- Una fila por ejercicio de un registro de gimnasio: ejercicio · series × repeticiones · kg.
-- kg es opcional (null = peso corporal: no suma volumen). Para pirámides se repite el ejercicio en otra fila.
-- Los límites son los mismos de `validateGymRows` en packages/core/src/gym.ts (GYM_LIMITS); el nombre se limpia
-- como `cleanGymName` (cualquier espacio, también tab y espacio duro, se colapsa a uno y se quitan los bordes).
-- Nota: el `\s` de Postgres depende del locale (podría incluir U+0085, que JS no cuenta); solo cambia el nombre
-- guardado, nunca produce un rechazo, porque la base limpia antes del check.
-- Se escribe solo por funciones (como session_logs, que se escribe solo por RPC desde 0013).

begin;

create table public.log_exercises (
  log_id uuid not null references public.session_logs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  position smallint not null,
  exercise text not null,
  sets smallint not null,
  reps smallint not null,
  kg numeric(4, 1),
  primary key (log_id, position),
  constraint log_exercises_position check (position between 0 and 29),
  constraint log_exercises_name check (
    exercise = btrim(regexp_replace(exercise, '[\s   -     　﻿]+', ' ', 'g')) and char_length(exercise) between 1 and 60
  ),
  constraint log_exercises_sets check (sets between 1 and 20),
  constraint log_exercises_reps check (reps between 1 and 100),
  -- kg nulo pasa el check (peso corporal); si hay kg: 0 < kg ≤ 500 y múltiplo de 0,5.
  constraint log_exercises_kg check (kg is null or (kg > 0 and kg <= 500 and mod(kg * 2, 1) = 0))
);

create index log_exercises_user_idx on public.log_exercises (user_id);

alter table public.log_exercises enable row level security;

create policy "users read own exercises"
  on public.log_exercises for select to authenticated
  using (user_id = (select auth.uid()));

-- Solo lectura directa (ADR 0008); el servidor (service_role) también, como en las tablas de 0008 y 0013.
revoke all on public.log_exercises from public, anon, authenticated;
grant select on public.log_exercises to authenticated;
grant all on public.log_exercises to service_role;

-- Interna: reemplaza las filas de un registro (ya verificado como gimnasio del usuario). 0 filas = sin ejercicios.
-- No la puede llamar nadie directo: la usan save_log_exercises y complete_session.
create function public.write_log_exercises(p_log_id uuid, p_user uuid, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  i int := 0;
  v_kg numeric;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 30 then
    raise exception 'invalid exercises';
  end if;

  delete from public.log_exercises where log_id = p_log_id;

  for r in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r) <> 'object'
       or jsonb_typeof(r -> 'exercise') is distinct from 'string'
       or jsonb_typeof(r -> 'sets') is distinct from 'number'
       or jsonb_typeof(r -> 'reps') is distinct from 'number'
       or (r ? 'kg' and jsonb_typeof(r -> 'kg') not in ('number', 'null')) then
      raise exception 'invalid exercises';
    end if;
    -- Series y repeticiones enteras y kg con a lo más un decimal: nada se redondea en silencio.
    if (r ->> 'sets')::numeric <> trunc((r ->> 'sets')::numeric)
       or (r ->> 'reps')::numeric <> trunc((r ->> 'reps')::numeric)
       or (r ->> 'sets')::numeric not between 1 and 20
       or (r ->> 'reps')::numeric not between 1 and 100 then
      raise exception 'invalid exercises';
    end if;
    v_kg := (r ->> 'kg')::numeric;
    if v_kg is not null and v_kg <> round(v_kg, 1) then
      raise exception 'invalid exercises';
    end if;
    insert into public.log_exercises (log_id, user_id, position, exercise, sets, reps, kg)
    values (
      p_log_id, p_user, i,
      btrim(regexp_replace(r ->> 'exercise', '[\s   -     　﻿]+', ' ', 'g')),
      (r ->> 'sets')::numeric::smallint, (r ->> 'reps')::numeric::smallint, v_kg
    );
    i := i + 1;
  end loop;
end;
$$;
-- Tampoco service_role: todo pasa por las funciones que verifican el dueño y el deporte.
revoke execute on function public.write_log_exercises(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- Corregir los ejercicios de un registro de gimnasio tuyo (0 a 30 filas; 0 = quitarlos todos).
-- Se puede corregir cualquier registro propio, también de semanas pasadas: es tu historial.
create function public.save_log_exercises(p_log_id uuid, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  log_sport text;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  select sport_id into log_sport from public.session_logs where id = p_log_id and user_id = uid for update;
  if not found then
    raise exception 'log not found';
  end if;
  if log_sport <> 'gym' then
    raise exception 'not a gym log';
  end if;
  perform public.write_log_exercises(p_log_id, uid, p_rows);
end;
$$;
revoke execute on function public.save_log_exercises(uuid, jsonb) from public, anon;
grant execute on function public.save_log_exercises(uuid, jsonb) to authenticated;

-- Si un registro deja de ser de gimnasio (p. ej. al cambiar el deporte en edit_week_plan), sus ejercicios se borran:
-- nunca quedan filas de gimnasio colgando de otro deporte.
create function public.drop_exercises_on_sport_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.log_exercises where log_id = new.id;
  return new;
end;
$$;
revoke execute on function public.drop_exercises_on_sport_change() from public, anon, authenticated;

create trigger session_logs_drop_exercises
  after update of sport_id on public.session_logs
  for each row
  when (old.sport_id = 'gym' and new.sport_id <> 'gym')
  execute function public.drop_exercises_on_sport_change();

-- ─────────────────────────────────────────────────────────────
-- complete_session (igual que 0019, más p_exercises): registrar el gimnasio y sus ejercicios en una sola operación.
-- ─────────────────────────────────────────────────────────────
drop function public.complete_session(uuid, int, int, text, int, text, text);

-- Igual que 0019, más p_exercises (null = conservar los ejercicios que tenía; array = reemplazarlos).
create function public.complete_session(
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
  if s.date < week_start then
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

commit;
