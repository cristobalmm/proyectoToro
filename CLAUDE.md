# CLAUDE.md — Coach Deportivo

## Qué es
PWA que planifica la semana deportiva (natación, tenis, …), registra check-ins y
replanifica según cumplimiento. Lee `docs/ARCHITECTURE.md` antes de cambios grandes.

## Estructura
- `apps/web` — Next.js (App Router) + Tailwind. UI, API routes, cron endpoints.
- `packages/core` — motor de reglas y métricas. **Puro: sin I/O, sin fetch, sin DB.**
- `packages/agent` — tools y loop del agente (proveedor de LLM gratuito tras un adaptador; ADR 0015).
- `supabase/migrations` — SQL. Nunca editar una migración ya aplicada; crear una nueva.
  Toda tabla nueva: RLS + políticas + `GRANT` mínimos en la misma migración (ADR 0008).
- `docs/` — arquitectura, modelo de datos, agente, ADRs, roadmap.

## Reglas del proyecto
- Costo cero: nada que cobre por uso (ADR 0015). La app debe funcionar completa sin el agente.
- Un plan SOLO se guarda si pasa `validatePlanV2()` de `@coach/core` sin bloqueos y sin advertencias que el
  usuario no haya aceptado (`unacceptedWarnings`, ADR 0017 §3 y ADR 0018 §3). Las advertencias solo las puede
  aceptar el usuario al editar, sesión por sesión; el motor nunca las genera.
- Toda lógica numérica (carga, progresión, métricas) va en `packages/core` con tests.
- El agente nunca recibe la secret key de Supabase ni escribe a DB directamente: usa handlers.
- Textos de UI y respuestas del agente: español de Chile.
- Todo cambio que se note en la app agrega su novedad (qué cambió y dónde está) al inicio de `apps/web/src/lib/news.ts`,
  en el mismo PR (ADR 0048).
- Código, nombres de variables y commits: inglés.

## Comandos
- `pnpm install`
- `pnpm dev` — app web
- `pnpm test` — Vitest en todos los paquetes
- `pnpm lint` / `pnpm typecheck`

## Forma de trabajo
- Usar *plan mode* antes de cada fase del `docs/ROADMAP.md`.
- En `packages/core`: escribir tests primero (subagente `test-writer`).
- Antes de commitear cambios relevantes: pedir revisión al subagente `code-reviewer`.
- Decisiones de arquitectura nuevas → agregar un ADR en `docs/adr/`.
- El dueño del proyecto quiere aprender: explica el porqué de las decisiones
  y prefiere avanzar en pasos pequeños y revisables.
