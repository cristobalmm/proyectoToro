-- ADR 0003 (calendario) y ADR 0004 (motivación)

create type event_category as enum ('busy', 'away', 'high_load', 'active', 'ignore');

-- Requisitos de cada deporte (para días fuera de casa)
alter table sports add column requirements text[] not null default '{}';
update sports set requirements = '{pool}' where id = 'swimming';
update sports set requirements = '{court,partner}' where id = 'tennis';
insert into sports (id, name, metric_unit, default_duration_min, requirements) values
  ('running',    'Trote',         'km', 30, '{}'),
  ('bodyweight', 'Peso corporal', null, 25, '{}');

create table calendar_connections (
  user_id uuid primary key references profiles(id) on delete cascade,
  provider text not null default 'google',
  encrypted_refresh_token text not null,   -- scope de solo lectura
  last_synced_at timestamptz
);

create table calendar_events (
  user_id uuid not null references profiles(id) on delete cascade,
  event_id text not null,
  provider_updated_at timestamptz not null, -- para clasificar solo si cambió
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  title_hash text not null,                 -- no se guarda el título en claro
  category event_category not null,
  confidence real,
  overridden boolean not null default false,
  primary key (user_id, event_id)
);

create table calendar_rules (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  title_pattern text not null,              -- ej. 'vacaciones', 'viaje'
  category event_category not null
);

create table achievements (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  code text not null,                       -- 'first_2000m', 'streak_4_weeks', ...
  achieved_at timestamptz not null default now(),
  session_log_id uuid references session_logs(id) on delete set null,
  unique (user_id, code)
);

create table session_feedback (
  session_log_id uuid primary key references session_logs(id) on delete cascade,
  card jsonb not null,                      -- tarjeta post-sesión (ADR 0004)
  created_at timestamptz not null default now()
);

create index on calendar_events (user_id, starts_at);
