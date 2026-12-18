-- 0023 — Aviso de la mañana: un solo aviso por persona y día (ADR 0024, 4c).
-- Si Vercel corre la tarea dos veces, la segunda no vuelve a avisar ni reemplaza el primer aviso.
-- (Si las dos corren en el mismo instante, avisa la que marca primero: puede ser la que vio el plan ya rehecho.)
-- La escribe solo el servidor: los permisos de `update` en profiles son por columna (0009) y esta no se agrega.

begin;

alter table public.profiles add column morning_sent_on date;

commit;
