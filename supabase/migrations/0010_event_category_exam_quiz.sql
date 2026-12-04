-- ADR 0012: categorías de evento según el tipo de calendario (sin LLM).
-- exam = examen (baja la carga de la semana); quiz = interrogación (sin intensidad ese día ni el anterior).
-- 'high_load' queda en el enum (Postgres no permite quitar valores) pero ya no se usa.
alter type event_category add value if not exists 'exam';
alter type event_category add value if not exists 'quiz';

-- Tipo que el usuario le asigna a cada calendario conectado.
create type calendar_kind as enum ('exam', 'quiz', 'busy', 'mixed');
alter table calendar_connections add column kind calendar_kind not null default 'mixed';

-- Permisos por columna (0005): el usuario puede ver y cambiar el tipo, nunca el secreto.
grant select (kind), update (kind) on calendar_connections to authenticated;
