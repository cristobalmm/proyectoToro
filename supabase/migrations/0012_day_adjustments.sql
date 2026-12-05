-- ADR 0014: ajustes del usuario por día (fase 2c).
-- La tabla context_overrides existe desde 0003 con RLS (0005) y permisos (0008): solo sus filas.

-- "No puedo entrenar ese día".
alter table context_overrides add column no_training boolean;

-- Día que el usuario tocó y al que pertenece la fila. Un ajuste puede tener dos filas de un día:
-- la del día elegido (anchor_date = date_to) y la de su víspera ("Carga normal" también el día anterior).
-- Lo que se elige directamente para un día gana sobre lo derivado de otro.
alter table context_overrides add column anchor_date date;

-- Defensa en la base, además de la validación del servidor.
alter table context_overrides
  add constraint context_overrides_facilities_known check (available_facilities is null or available_facilities <@ array['pool', 'court']::text[]),
  add constraint context_overrides_source_known check (source in ('tap', 'chat')),
  add constraint context_overrides_tap_single_day check (source <> 'tap' or (date_from = date_to and anchor_date is not null));

-- Un ajuste por día y por día de origen (doble toque u otra pestaña no duplican).
create unique index context_overrides_tap_unique on context_overrides (user_id, anchor_date, date_to) where source = 'tap';

-- Guarda el ajuste de un día de forma atómica: borra el anterior de ese día (con su víspera) e inserta el nuevo,
-- y marca que el contexto cambió para que el plan se rehaga aunque la replanificación de ahora falle
-- (ensureWeekPlan compara calendar_changed_at con la creación del plan: ADR 0013).
-- `security definer` porque el usuario no puede escribir calendar_changed_at; por eso valida todo aquí.
create or replace function public.save_day_adjustment(p_date date, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  local_today date;
  r jsonb;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_date is null then
    raise exception 'invalid date';
  end if;
  select (now() at time zone coalesce(nullif(timezone, ''), 'America/Santiago'))::date
    into local_today from public.profiles where id = uid;
  if local_today is null then
    raise exception 'profile not found';
  end if;
  -- Desde hoy hasta 14 días: el pasado ya pasó.
  if p_date < local_today or p_date > local_today + 14 then
    raise exception 'date out of range';
  end if;
  if jsonb_typeof(coalesce(p_rows, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 2 then
    raise exception 'invalid rows';
  end if;

  -- Un ajuste a la vez por usuario.
  perform pg_advisory_xact_lock(hashtextextended('day_adjust:' || uid::text, 0));

  delete from public.context_overrides where user_id = uid and source = 'tap' and anchor_date = p_date;

  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    -- Cada fila es el día elegido o su víspera.
    if (r->>'date')::date is null or (r->>'date')::date not in (p_date, p_date - 1) or (r->>'date')::date < local_today then
      raise exception 'invalid row date';
    end if;
    if r ? 'available_facilities' and jsonb_typeof(r->'available_facilities') not in ('array', 'null') then
      raise exception 'invalid facilities';
    end if;
    insert into public.context_overrides
      (user_id, date_from, date_to, anchor_date, away, available_facilities, load, no_training, source)
    values (
      uid,
      (r->>'date')::date,
      (r->>'date')::date,
      p_date,
      (r->>'away')::boolean,
      case when r ? 'available_facilities' and jsonb_typeof(r->'available_facilities') = 'array'
           then array(select jsonb_array_elements_text(r->'available_facilities')) end,
      (r->>'load')::public.load_level,
      (r->>'no_training')::boolean,
      'tap'
    );
  end loop;

  update public.profiles set calendar_changed_at = now() where id = uid;
end;
$$;

revoke execute on function public.save_day_adjustment(date, jsonb) from public, anon;
grant execute on function public.save_day_adjustment(date, jsonb) to authenticated;
