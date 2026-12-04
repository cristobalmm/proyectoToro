-- ADR 0003 (actualizado): calendarios vía enlaces .ics (iCloud + Outlook UC)

create type calendar_provider as enum ('ics', 'caldav', 'outlook', 'google');

alter table calendar_connections drop column provider;
alter table calendar_connections rename column encrypted_refresh_token to encrypted_secret; -- URL .ics o token
alter table calendar_connections
  add column provider calendar_provider not null default 'ics',
  add column label text not null default 'Calendario',        -- ej. 'iCloud personal', 'UC'
  add column default_category event_category;                  -- ej. UC → 'busy'

drop index if exists calendar_connections_user_id_provider_idx;
create unique index on calendar_connections (user_id, label);

alter table calendar_events
  add column connection_id bigint references calendar_connections(id) on delete cascade;
