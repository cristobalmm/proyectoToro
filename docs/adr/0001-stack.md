# ADR 0001 — Stack tecnológico

**Estado:** Aceptado

## Contexto
Proyecto personal, un desarrollador, objetivo: producción usable desde el celular y
aprender Claude Code + agentes. Experiencia previa en React, Node.js, PostgreSQL y Python.

## Decisión
- **Next.js (App Router) + TypeScript** como app full-stack, desplegada en **Vercel**.
- **PWA** en vez de app nativa (Expo/React Native).
- **Supabase** para PostgreSQL + Auth + RLS.
- **Claude API** (`@anthropic-ai/sdk`) con tool use para el agente.
- **Monorepo** con pnpm workspaces: `apps/web`, `packages/core`, `packages/agent`.

## Alternativas consideradas
| Opción | Por qué no (por ahora) |
|---|---|
| Expo / React Native | Más fricción de deploy (tiendas, builds). PWA basta para check-ins y push |
| Backend Python (FastAPI) | Dos lenguajes y dos deploys; TS de punta a punta simplifica |
| Neon + Auth.js | Supabase entrega DB + auth + RLS en uno |

## Consecuencias
- Push en iPhone requiere instalar la PWA en la pantalla de inicio.
- Si después se quiere app nativa, `core` y `agent` se reutilizan tal cual.
