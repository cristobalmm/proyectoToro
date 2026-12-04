-- ADR 0013: sincronización de calendarios.

-- 1. Estado de cada conexión: reintentos con espera creciente y un código de error (nunca la URL).
alter table calendar_connections
  add column last_attempt_at timestamptz,
  add column fail_count int not null default 0,
  add column last_error text;
grant select (last_attempt_at, fail_count, last_error) on calendar_connections to authenticated;

-- 2. Cuándo cambió por última vez el calendario de forma relevante para el plan.
--    Si es posterior a la creación del plan vigente, el plan se rehace (aunque un intento anterior haya fallado).
--    El usuario puede leerlo (select de tabla en 0008) pero no escribirlo (update por columnas en 0009).
alter table profiles add column calendar_changed_at timestamptz;

-- 3. Reemplazo atómico de los eventos de una conexión en una ventana de tiempo.
--    Borrar + insertar en una transacción: si algo falla, quedan los eventos anteriores.
create or replace function public.replace_calendar_events(
  p_user uuid,
  p_connection bigint,
  p_from timestamptz,
  p_to timestamptz,
  p_rows jsonb,
  p_relevant_change boolean
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.calendar_connections where id = p_connection and user_id = p_user) then
    raise exception 'connection_not_found';
  end if;

  delete from public.calendar_events
   where user_id = p_user and connection_id = p_connection
     and ((starts_at < p_to and ends_at > p_from) or ends_at < p_from - interval '14 days');

  insert into public.calendar_events
    (user_id, connection_id, event_id, provider_updated_at, starts_at, ends_at, all_day, title_hash, category, overridden)
  select p_user, p_connection, r.event_id, r.provider_updated_at, r.starts_at, r.ends_at, r.all_day, r.title_hash, r.category, r.overridden
    from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as r(
      event_id text, provider_updated_at timestamptz, starts_at timestamptz, ends_at timestamptz,
      all_day boolean, title_hash text, category public.event_category, overridden boolean)
  on conflict (user_id, event_id) do update set
    connection_id = excluded.connection_id,
    provider_updated_at = excluded.provider_updated_at,
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at,
    all_day = excluded.all_day,
    title_hash = excluded.title_hash,
    category = excluded.category,
    overridden = excluded.overridden;

  update public.calendar_connections
     set last_synced_at = now(), fail_count = 0, last_error = null
   where id = p_connection;

  if p_relevant_change then
    update public.profiles set calendar_changed_at = now() where id = p_user;
  end if;
end;
$$;

revoke execute on function public.replace_calendar_events(uuid, bigint, timestamptz, timestamptz, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.replace_calendar_events(uuid, bigint, timestamptz, timestamptz, jsonb, boolean) to service_role;
