-- Coach Deportivo — esquema inicial
-- Ver docs/DATA_MODEL.md

create type session_status as enum ('pending', 'done', 'skipped', 'moved');
create type intensity_level as enum ('easy', 'moderate', 'hard');
create type log_source as enum ('tap', 'chat', 'import');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  timezone text not null default 'America/Santiago',
  weekly_minutes_goal int not null default 150 check (weekly_minutes_goal > 0),
  created_at timestamptz not null default now()
);

create table sports (
  id text primary key,                 -- 'swimming', 'tennis', ...
  name text not null,                  -- 'Natación'
  metric_unit text,                    -- 'm', 'sets', 'km' o null
  default_duration_min int not null default 60
);

create table user_sports (
  user_id uuid references profiles(id) on delete cascade,
  sport_id text references sports(id),
  preference smallint not null default 3 check (preference between 1 and 5),
  typical_duration_min int,
  primary key (user_id, sport_id)
);

create table availability (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = lunes
  start_time time not null,
  end_time time not null check (end_time > start_time)
);

create table weekly_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  week_start date not null,             -- lunes de la semana
  version int not null default 1,
  is_current boolean not null default true,
  target_minutes int not null,
  target_load int not null,             -- suma de session-RPE objetivo
  rationale text,
  created_at timestamptz not null default now(),
  unique (user_id, week_start, version)
);

create table planned_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references weekly_plans(id) on delete cascade,
  date date not null,
  sport_id text not null references sports(id),
  duration_min int not null check (duration_min > 0),
  distance_m int,
  intensity intensity_level not null default 'moderate',
  notes text,
  status session_status not null default 'pending'
);

create table session_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  planned_session_id uuid references planned_sessions(id) on delete set null,
  date date not null,
  sport_id text not null references sports(id),
  duration_min int not null check (duration_min > 0),
  distance_m int,
  rpe smallint check (rpe between 1 and 10),
  notes text,
  source log_source not null default 'tap',
  created_at timestamptz not null default now()
);

create table plan_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  from_plan_id uuid references weekly_plans(id),
  to_plan_id uuid references weekly_plans(id),
  trigger text not null,                -- 'skipped_session' | 'weekly_cron' | 'chat'
  before jsonb,
  after jsonb,
  explanation text,
  created_at timestamptz not null default now()
);

create table agent_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  trigger text not null,
  model text not null,
  input_tokens int,
  output_tokens int,
  tools_called text[],
  validation_failures int not null default 0,
  latency_ms int,
  error text,
  created_at timestamptz not null default now()
);

create table push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null
);

-- Índices
create index on planned_sessions (plan_id, date);
create index on session_logs (user_id, date desc);
create index on weekly_plans (user_id, week_start) where is_current;

-- RLS: cada usuario solo ve lo suyo
-- TODO(fase 1): habilitar RLS y crear políticas `user_id = auth.uid()`
-- en todas las tablas con user_id. planned_sessions se protege vía join a weekly_plans.

-- Seed
insert into sports (id, name, metric_unit, default_duration_min) values
  ('swimming', 'Natación', 'm', 45),
  ('tennis',   'Tenis',    null, 60);
