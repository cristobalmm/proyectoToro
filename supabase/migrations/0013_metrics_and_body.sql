-- Fase 3a (ADR 0016): detalles de cada sesión, meta de constancia, estatura y peso.
-- Antes de aplicar, verificar que ningún registro existente viole las restricciones nuevas (debe dar 0):
--   select count(*) from session_logs where duration_min > 600 or distance_m <= 0 or distance_m > 50000;
-- Todo en una transacción: si algo falla, no queda nada aplicado a medias.
begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Detalles del registro: intensidad (tenis 1–3, natación sin distancia) y defensas en la base,
--    las mismas guardas que el motor (packages/core/src/metrics.ts).
-- ─────────────────────────────────────────────────────────────
alter table session_logs add column intensity intensity_level;
alter table session_logs
  add constraint session_logs_distance_positive check (distance_m is null or (distance_m > 0 and distance_m <= 50000)),
  add constraint session_logs_duration_max check (duration_min <= 600),
  -- Más rápido que ~130 m/min (récord mundial de 100 m libre ≈ 46 s) es un error de ingreso.
  add constraint session_logs_speed_plausible check (distance_m is null or distance_m <= duration_min * 130);

-- Los registros solo se escriben por funciones que validan (complete_session, set_session_status; ADR 0010).
-- La app nunca escribe directo en session_logs: se quita ese permiso al usuario.
revoke insert, update, delete on session_logs from authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2. Perfil: días meta por semana (constancia), estatura y recordatorio de peso cada 4 semanas.
-- ─────────────────────────────────────────────────────────────
alter table profiles
  add column target_days_per_week smallint not null default 3 check (target_days_per_week between 1 and 7),
  add column height_cm smallint check (height_cm between 100 and 250),
  add column weigh_reminder boolean not null default true;
grant update (target_days_per_week, height_cm, weigh_reminder) on profiles to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. Historial de peso: opcional, solo lo ve su dueño (ADR 0008: RLS + políticas + GRANT mínimos).
-- ─────────────────────────────────────────────────────────────
create table body_weights (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5, 1) not null check (weight_kg between 25 and 300),
  created_at timestamptz not null default now(),
  unique (user_id, measured_on)
);
alter table body_weights enable row level security;

create policy "body_weights_select_own" on body_weights for select to authenticated using (user_id = (select auth.uid()));
create policy "body_weights_insert_own" on body_weights for insert to authenticated with check (user_id = (select auth.uid()));
create policy "body_weights_update_own" on body_weights for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "body_weights_delete_own" on body_weights for delete to authenticated using (user_id = (select auth.uid()));

revoke all on body_weights from anon, authenticated;
grant select, delete on body_weights to authenticated;
grant insert (user_id, measured_on, weight_kg) on body_weights to authenticated;
grant update (weight_kg) on body_weights to authenticated;
grant all on body_weights to service_role;

-- ─────────────────────────────────────────────────────────────
-- 4. Check-in con detalles. Las dos funciones:
--    - toman el candado de la semana ANTES de leer la sesión vigente (así un save_week_plan simultáneo no deja
--      el registro colgando de un plan reemplazado; corrige el patrón de 0009);
--    - son `security definer` porque planned_sessions es de solo lectura para el usuario: verifican ellas mismas
--      que la sesión es de SU plan vigente de ESTA semana.
-- ─────────────────────────────────────────────────────────────

-- Lee la sesión vigente del usuario con el candado de su semana ya tomado.
create or replace function public.lock_current_session(p_session uuid, p_uid uuid)
returns table (id uuid, date date, sport_id text, duration_min int, intensity public.intensity_level, status public.session_status)
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws date;
begin
  select p.week_start into ws
  from public.planned_sessions ps join public.weekly_plans p on p.id = ps.plan_id
  where ps.id = p_session and p.user_id = p_uid;
  if not found then
    raise exception 'session not found';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_uid::text || ws::text));
  -- Releída después del candado: ahora sí es la vigente.
  return query
    select ps.id, ps.date, ps.sport_id, ps.duration_min, ps.intensity, ps.status
    from public.planned_sessions ps join public.weekly_plans p on p.id = ps.plan_id
    where ps.id = p_session and p.user_id = p_uid and p.is_current;
  if not found then
    raise exception 'session not found';
  end if;
end;
$$;
revoke execute on function public.lock_current_session(uuid, uuid) from public, anon, authenticated;

-- Marcar hecha CON detalles (tiempo, distancia en natación, intensidad). Reemplaza el registro por toque.
create or replace function public.complete_session(
  p_session uuid,
  p_duration int,
  p_distance int default null,
  p_intensity text default null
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
  if p_distance is not null and (p_distance < 1 or p_distance > 50000 or p_distance > p_duration * 130) then
    raise exception 'invalid distance';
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
  -- La distancia solo tiene sentido en natación.
  if p_distance is not null and s.sport_id <> 'swimming' then
    raise exception 'distance only for swimming';
  end if;

  delete from public.session_logs where planned_session_id = s.id and source = 'tap' and user_id = uid;
  insert into public.session_logs (user_id, planned_session_id, date, sport_id, duration_min, distance_m, intensity, source)
  values (uid, s.id, s.date, s.sport_id, p_duration, p_distance, p_intensity::public.intensity_level, 'tap');

  update public.planned_sessions set status = 'done' where id = s.id;
end;
$$;
revoke execute on function public.complete_session(uuid, int, int, text) from public, anon;
grant execute on function public.complete_session(uuid, int, int, text) to authenticated;

-- set_session_status (0009) redefinida: mismo contrato, pero
--   - toma el candado antes de leer (lock_current_session);
--   - "hecha" sobre una sesión que ya tiene registro por toque NO lo pisa (conserva distancia e intensidad);
--   - el registro nuevo copia la intensidad planificada.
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
  if s.date < week_start then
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

commit;
