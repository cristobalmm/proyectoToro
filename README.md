# 🏊🎾 proyectoToro — Coach Deportivo

PWA que arma tu semana deportiva, registra lo que hiciste en segundos y **se replanifica
sola** cuando no cumples. Proyecto personal para aprender Claude Code y agentes en producción.

## Documentación
- [Arquitectura](docs/ARCHITECTURE.md)
- [Modelo de datos](docs/DATA_MODEL.md)
- [Diseño del agente](docs/AGENT.md)
- [Roadmap](docs/ROADMAP.md)
- [Decisiones (ADRs)](docs/adr/)

## Stack
Next.js · TypeScript · Supabase (Postgres + Auth) · Claude API · Vercel · pnpm workspaces

## Estado
Fase 0 — esqueleto y arquitectura. `apps/web` se genera en la fase 0 con:

```bash
pnpm create next-app apps/web --ts --tailwind --app --eslint
```
