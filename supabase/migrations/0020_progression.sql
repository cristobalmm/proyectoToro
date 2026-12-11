-- 0020 · Progresión sugerida (ADR 0021, paso P4b)
-- 1. profiles.last_progression: el último cambio de progresión que aceptaste (dirección, qué cambió, de cuánto a
--    cuánto y cuándo). Sirve para alternar +5 min / +1 día y para sugerir volver atrás si no cumples 2 semanas.
--    El "Ahora no" no se guarda aquí (se recuerda en el celular hasta la semana siguiente, decisión del dueño).
-- 2. apply_progression: aplica una sugerencia aceptada de forma atómica. Solo pasos válidos (±5 min en un deporte
--    tuyo, ±1 día entre 1 y 5) y solo si el valor actual sigue siendo el que viste (si no, 'progression_changed').
-- No toca datos existentes. Orden de deploy: primero esta migración y después la web.
begin;

alter table public.profiles add column last_progression jsonb;
alter table public.profiles
  add constraint profiles_last_progression_ok check (
    last_progression is null or (
      jsonb_typeof(last_progression) = 'object'
      and last_progression ->> 'direction' in ('up', 'down')
      and last_progression ->> 'change' in ('minutes', 'days')
      and jsonb_typeof(last_progression -> 'from') = 'number'
      and jsonb_typeof(last_progression -> 'to') = 'number'
      and (last_progression ->> 'at') ~ '^\d{4}-\d{2}-\d{2}$'
    )
  );

create function public.apply_progression(
  p_direction text,
  p_change text,
  p_sport text,
  p_from int,
  p_to int
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  current_value int;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_direction not in ('up', 'down') or p_change not in ('minutes', 'days') then
    raise exception 'invalid progression';
  end if;

  if p_change = 'days' then
    -- ±1 día, entre 1 y 5 (más de 5 no se sugiere, F21).
    if p_to - p_from <> (case when p_direction = 'up' then 1 else -1 end) or p_to not between 1 and 5 or p_sport is not null then
      raise exception 'invalid progression';
    end if;
    select target_days_per_week into current_value from public.profiles where id = uid for update;
    if current_value is distinct from p_from then
      raise exception 'progression_changed';
    end if;
    update public.profiles set target_days_per_week = p_to where id = uid;
  else
    -- ±5 min en uno de tus deportes, dentro del rango de user_sports (10–240, migración 0007).
    if p_to - p_from <> (case when p_direction = 'up' then 5 else -5 end) or p_to not between 10 and 240 or p_sport is null then
      raise exception 'invalid progression';
    end if;
    select typical_duration_min into current_value from public.user_sports where user_id = uid and sport_id = p_sport for update;
    if not found or current_value is distinct from p_from then
      raise exception 'progression_changed';
    end if;
    update public.user_sports set typical_duration_min = p_to where user_id = uid and sport_id = p_sport;
  end if;

  update public.profiles
  set last_progression = jsonb_strip_nulls(jsonb_build_object(
    'direction', p_direction,
    'change', p_change,
    'sportId', p_sport,
    'from', p_from,
    'to', p_to,
    'at', public.user_today(uid)::text
  ))
  where id = uid;
end;
$$;
revoke execute on function public.apply_progression(text, text, text, int, int) from public, anon;
grant execute on function public.apply_progression(text, text, text, int, int) to authenticated;

commit;
