-- 0025 · Límite de intentos (ADR 0042)
-- Cuenta intentos recientes por persona (código por correo, links de calendario). La usa solo el servidor.
-- `key_hash` es un HMAC del correo o del id: aquí nunca queda el correo.
-- Orden de deploy: la app nueva funciona sin esta migración; hasta correrla, estos límites no se aplican.
begin;

create table public.rate_limit_hits (
  id bigint generated always as identity primary key,
  bucket text not null check (char_length(bucket) between 1 and 40),
  key_hash text not null check (char_length(key_hash) = 64),
  created_at timestamptz not null default now()
);
create index rate_limit_hits_key_idx on public.rate_limit_hits (bucket, key_hash, created_at desc);
create index rate_limit_hits_created_idx on public.rate_limit_hits (created_at);

-- RLS activo y sin políticas: ninguna persona puede leer ni escribir, tampoco lo suyo. Solo el servidor.
alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from public, anon, authenticated, service_role;
-- `update` lo exige el `for update skip locked` de la limpieza.
grant select, insert, update, delete on public.rate_limit_hits to service_role;

-- true = se permite (y queda anotado); false = ya llegó al máximo en la ventana.
-- Un intento rechazado no se anota: insistir no alarga la espera.
create or replace function public.take_rate_limit(p_bucket text, p_key_hash text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_max is null or p_max < 1 or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid limit';
  end if;

  -- Dos intentos simultáneos de la misma persona se cuentan de a uno.
  perform pg_advisory_xact_lock(hashtextextended(p_bucket || ':' || p_key_hash, 0));

  -- Limpieza: nada de más de un día sirve (la ventana máxima es un día). De a poco, sin esperar a otras limpiezas.
  delete from public.rate_limit_hits
  where id in (
    select h.id from public.rate_limit_hits h
    where h.created_at < now() - interval '1 day'
    order by h.created_at
    limit 500
    for update skip locked
  );

  if (
    select count(*) from public.rate_limit_hits h
    where h.bucket = p_bucket and h.key_hash = p_key_hash
      and h.created_at > now() - make_interval(secs => p_window_seconds)
  ) >= p_max then
    return false;
  end if;

  insert into public.rate_limit_hits (bucket, key_hash) values (p_bucket, p_key_hash);
  return true;
end;
$$;
revoke execute on function public.take_rate_limit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.take_rate_limit(text, text, int, int) to service_role;

commit;
