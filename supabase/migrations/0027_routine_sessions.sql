-- 0027 · Plan fijo (ADR 0047)
-- Las sesiones que la persona ya hace cada semana: día, deporte y franja. Sin filas: la app arma la semana, como siempre.
-- Los minutos no van aquí: son los habituales de cada deporte (`user_sports`).
-- Orden de deploy: la app nueva funciona sin esta migración; hasta correrla, la opción no aparece en Ajustes.
begin;

create table public.routine_sessions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  sport_id text not null references public.sports (id) on delete cascade,
  part text not null check (part in ('morning', 'afternoon', 'evening')),
  primary key (user_id, weekday)
);

-- Cada persona lee solo lo suyo y lo escribe solo con save_routine; el servidor lo lee para armar el plan.
alter table public.routine_sessions enable row level security;
create policy "users read own routine"
  on public.routine_sessions for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.routine_sessions from public, anon, authenticated, service_role;
grant select on public.routine_sessions to authenticated, service_role;

-- Reemplaza el plan fijo completo en una transacción. Lista vacía: la app vuelve a armar la semana.
-- `security definer` porque la persona no escribe la tabla directo: solo toca filas de auth.uid().
create function public.save_routine(p_sessions jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  -- Reglas esenciales (espejo de validateSetup); día, franja y repetidos los revisa la tabla.
  if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) > 6 then
    raise exception 'routine: invalid sessions';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_sessions) s
    where not exists (select 1 from public.user_sports us where us.user_id = uid and us.sport_id = s ->> 'sportId')
  ) then
    raise exception 'routine: sport not chosen';
  end if;

  -- Dos guardados simultáneos de la misma persona van de a uno.
  perform 1 from public.profiles where id = uid for update;

  delete from public.routine_sessions where user_id = uid;
  insert into public.routine_sessions (user_id, weekday, sport_id, part)
  select uid, (s ->> 'weekday')::smallint, s ->> 'sportId', s ->> 'part'
  from jsonb_array_elements(p_sessions) as s;
end;
$$;

revoke execute on function public.save_routine(jsonb) from public, anon;
grant execute on function public.save_routine(jsonb) to authenticated;

-- PostgREST lee de nuevo el esquema: sin esto la opción podría tardar en aparecer.
notify pgrst, 'reload schema';

commit;
