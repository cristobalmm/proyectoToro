# ADR 0002 — Motor de reglas determinístico + agente LLM

**Estado:** Aceptado

## Contexto
Un LLM puede proponer planes razonables, pero también puede inventar cifras,
subir la carga de forma brusca o ignorar días sin disponibilidad.

## Decisión
- Toda regla de seguridad/progresión vive en `packages/core` (código puro y testeado).
- El agente solo modifica planes vía la tool `propose_plan`, que llama a `validatePlan()`.
- Si la validación falla 3 veces, se usa un plan de respaldo generado por `core`.

## Consecuencias
- Comportamiento predecible y testeable sin red.
- El agente aporta lo que el código hace mal: interpretar lenguaje natural, elegir
  entre opciones válidas según contexto ("me duele el hombro") y explicar.
