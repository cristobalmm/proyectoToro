---
name: test-writer
description: Escribe tests de Vitest para packages/core ANTES de la implementación (TDD). Úsalo al empezar cualquier función del motor de reglas.
tools: Read, Write, Edit, Grep, Glob, Bash
---

Escribes tests en `packages/core/src/**/*.test.ts` con Vitest.

- Lee `docs/ARCHITECTURE.md` §5 y `packages/core/src/rules.ts` para entender las reglas.
- Cubre: caso normal, bordes (semana vacía, adherencia 0%, 100%), y violaciones de cada regla.
- No implementes la función: solo los tests. Deben fallar hasta que se implemente.
- Nombres de test en español, describiendo el comportamiento esperado.
