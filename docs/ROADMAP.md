# Roadmap

Cada fase deja algo **usable en el celular** y entrena una práctica de Claude Code.

| Fase | Entregable | Práctica de Claude Code |
|---|---|---|
| **0. Setup** | Monorepo, Supabase, deploy "hola mundo" en Vercel | Leer y ajustar `CLAUDE.md`; *plan mode* antes de cada fase |
| **1. Plan manual** | Login, cargar deportes y disponibilidad, plan semanal fijo, check-in ✅/❌ | Subagente `test-writer`; MCP de Supabase/Postgres |
| **2. Motor de reglas + calendario** | `packages/core` testeado; calendarios iCloud + Outlook UC vía enlaces .ics (solo lectura) + clasificación de eventos; progreso semanal visible | TDD: tests primero, luego implementación |
| **3. Agente + motivación** (3a sin IA: tarjeta honesta y conocimiento; 3b chat con Groq gratis, ADR 0015) | Replanificación automática, chat de check-in y de contexto (`set_day_context`), chips por día, tarjeta post-sesión honesta, logros | Diseño de tools; evals; subagente `code-reviewer` |
| **4. PWA + push** | Instalable, recordatorios diarios, aviso de replan | *Hooks* (lint + typecheck automático) |
| **5. Producción** | Cron, rate limit, `agent_runs`, dominio | Claude Code headless en GitHub Actions (revisión de PRs) |
| **6. Extras** | Adaptador Strava (reloj), CalDAV (iCloud) / Microsoft Graph (UC) si hace falta, gráficos avanzados, más deportes | Skills propias (ej. "agregar deporte nuevo") |

## MVP = fases 0–3
Criterio de "listo": usarlo tú mismo **2 semanas seguidas** sin abrir el computador.
