-- 0026 · Experiencia (ADR 0045)
-- Cómo parte la persona: 'beginner' (recién empieza o vuelve después de mucho) o 'regular'. null: no ha respondido y
-- se trata como 'regular', así que nada cambia para las cuentas que ya existen.
-- Orden de deploy: la app nueva funciona sin esta migración; hasta correrla, la pregunta no aparece.
-- RLS: `profiles` ya la tiene (0005); la columna nueva solo necesita su permiso de escritura.
begin;

alter table public.profiles
  add column experience text check (experience in ('beginner', 'regular'));

grant update (experience) on public.profiles to authenticated;

commit;
