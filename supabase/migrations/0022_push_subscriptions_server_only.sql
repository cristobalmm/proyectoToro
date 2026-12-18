-- 0022 — Suscripciones push: solo las escribe el servidor (ADR 0024, 4b).
-- El servidor manda peticiones al `endpoint` guardado. Si una persona pudiera escribir su fila directo (con su
-- sesión y la llave pública), podría poner cualquier dirección y saltarse la validación de `savePushSubscription`
-- (que solo acepta servicios de push conocidos). Por eso: la persona puede ver y borrar las suyas, no crear ni editar.
-- `updated_at`: la última vez que ese dispositivo se activó; con ella se dejan las 5 más recientes por persona.

begin;

revoke insert, update on public.push_subscriptions from authenticated, anon;

-- La política de 0005 ("for all") también permitía insert/update: se cambia por una para ver y otra para borrar,
-- para que un GRANT futuro no reabra la escritura directa.
drop policy "users manage own rows" on public.push_subscriptions;

create policy "users read own push subscriptions" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

create policy "users delete own push subscriptions" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

alter table public.push_subscriptions add column updated_at timestamptz not null default now();

create index push_subscriptions_user_updated_idx on public.push_subscriptions (user_id, updated_at desc);

commit;
