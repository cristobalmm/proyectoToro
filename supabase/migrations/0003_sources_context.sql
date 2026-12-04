-- ADR 0005 (fuentes de datos) y ADR 0006 (contexto conversacional)

-- Fuentes de datos configurables (por defecto: solo registro manual)
alter table profiles add column data_sources text[] not null default '{manual}';

alter type log_source add value if not exists 'strava';
alter type log_source add value if not exists 'garmin';
alter type log_source add value if not exists 'apple_health';
alter type log_source add value if not exists 'health_connect';

-- Campos opcionales que solo llegan con reloj
alter table session_logs
  add column external_id text,          -- id de la actividad en la fuente (evita duplicados)
  add column avg_hr smallint,
  add column max_hr smallint,
  add column calories int,
  add column pool_length_m smallint,
  add column strokes int,
  add column swolf smallint;

create unique index on session_logs (user_id, source, external_id) where external_id is not null;

-- Calendarios: varios proveedores y varios calendarios por usuario
alter table calendar_connections drop constraint calendar_connections_pkey;
alter table calendar_connections
  add column id bigint generated always as identity primary key,
  add column selected_calendar_ids text[] not null default '{}';
create unique index on calendar_connections (user_id, provider);

-- Overrides del usuario: máxima prioridad al decidir el contexto de un día
create type load_level as enum ('normal', 'high');

create table context_overrides (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  away boolean,                          -- null = no se sobreescribe
  available_facilities text[],           -- ej. '{pool}'
  load load_level,
  preference text,                       -- ej. 'sesiones cortas'
  note text,
  source text not null default 'chat',   -- 'chat' | 'tap'
  created_at timestamptz not null default now()
);

create index on context_overrides (user_id, date_from, date_to);
