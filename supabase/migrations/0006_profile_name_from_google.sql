-- ADR 0009: con login de Google, el nombre viene en raw_user_meta_data (full_name / name).
-- Se usa el primer nombre ("Cristóbal") en vez de la parte inicial del correo.

-- Primer nombre a partir de los metadatos del usuario (o null si no hay).
create or replace function public.first_name_from_meta(meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(left(split_part(btrim(coalesce(
    nullif(meta ->> 'display_name', ''),
    nullif(meta ->> 'full_name', ''),
    nullif(meta ->> 'name', ''),
    ''
  )), ' ', 1), 50), '');
$$;

-- Alta de usuario: primer nombre, si no la parte del correo, si no "Usuario".
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      public.first_name_from_meta(new.raw_user_meta_data),
      nullif(left(split_part(new.email, '@', 1), 50), ''),
      'Usuario'
    )
  );
  return new;
end;
$$;

-- Usuario EXISTENTE que vincula Google después (Supabase no crea un usuario nuevo, actualiza
-- sus metadatos): si su nombre todavía es el del correo, se reemplaza por el de Google.
-- Nunca pisa un nombre que el usuario haya cambiado a mano.
create or replace function public.handle_user_meta_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_name text := public.first_name_from_meta(new.raw_user_meta_data);
begin
  if new_name is not null then
    update public.profiles
    set display_name = new_name
    where id = new.id
      and display_name = left(split_part(new.email, '@', 1), 50);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_meta_updated
  after update of raw_user_meta_data on auth.users
  for each row execute function public.handle_user_meta_update();

-- Perfiles que ya existen y ya tienen nombre de Google en sus metadatos.
update public.profiles p
set display_name = public.first_name_from_meta(u.raw_user_meta_data)
from auth.users u
where u.id = p.id
  and p.display_name = left(split_part(u.email, '@', 1), 50)
  and public.first_name_from_meta(u.raw_user_meta_data) is not null;
