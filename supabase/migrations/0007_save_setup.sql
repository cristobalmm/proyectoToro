-- Fase 1b: configuración inicial (deportes, meta semanal, horarios).

-- Saber si el usuario ya completó la configuración (para redirigirlo la primera vez).
alter table profiles add column setup_completed_at timestamptz;

-- Mismos límites que validateSetup() en @coach/core: la base de datos es la última defensa.
alter table profiles
  add constraint profiles_weekly_goal_range check (weekly_minutes_goal between 30 and 600);
alter table user_sports
  add constraint user_sports_duration_range check (typical_duration_min between 10 and 240);

-- Una franja por día no se repite (evita duplicados si hay dos guardados simultáneos).
create unique index availability_user_day_start on availability (user_id, weekday, start_time);

-- Guarda toda la configuración en UNA transacción: si algo falla, no queda nada a medias.
-- `security invoker`: corre con los permisos del usuario, así que RLS sigue aplicando
-- (solo puede tocar sus propias filas). Ver ADR 0010.
-- La validación completa (validateSetup) corre en el servidor; esta función repite las reglas
-- esenciales porque también se puede llamar directo con la publishable key.
create or replace function public.save_setup(p_goal int, p_sports jsonb, p_slots jsonb)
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
  if jsonb_typeof(p_sports) <> 'array' or jsonb_array_length(p_sports) = 0 then
    raise exception 'setup: at least one sport is required';
  end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) = 0 then
    raise exception 'setup: at least one availability slot is required';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sports) s
    where jsonb_typeof(s -> 'typicalDurationMin') <> 'number'
  ) then
    raise exception 'setup: every sport needs a duration';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_slots) a
    where (a ->> 'startTime', a ->> 'endTime') not in (('07:00', '12:00'), ('12:00', '18:00'), ('18:00', '22:00'))
  ) then
    raise exception 'setup: unknown time slot';
  end if;

  -- Serializa guardados simultáneos del mismo usuario (doble click, dos pestañas).
  perform 1 from public.profiles where id = uid for update;

  update public.profiles
  set weekly_minutes_goal = p_goal,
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

revoke execute on function public.save_setup(int, jsonb, jsonb) from public, anon;
grant execute on function public.save_setup(int, jsonb, jsonb) to authenticated;
