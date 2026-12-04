# Conocimiento curado por deporte (ADR 0004)

El agente usa **solo** estos archivos para explicar qué músculos trabajas y por qué
una sesión te hace bien. Así no inventa fisiología.

## Formato (`<sport>.json`)
```json
{
  "sport": "swimming",
  "muscles": { "primary": ["..."], "secondary": ["..."] },
  "by_intensity": {
    "easy":     { "energy_system": "...", "benefits": ["..."] },
    "moderate": { "energy_system": "...", "benefits": ["..."] },
    "hard":     { "energy_system": "...", "benefits": ["..."] }
  },
  "frequency_notes": "Qué se logra con 1, 2–3 y 4+ sesiones por semana",
  "sources": [{ "title": "...", "url": "..." }]
}
```

## Tarea pendiente (tuya)
Escribir `swimming.json` y `tennis.json` a partir de fuentes confiables
(OMS, guías de colegios de medicina deportiva, federaciones) y anotarlas en `sources`.
Es una buena tarea para hacer junto a Claude: tú revisas y validas cada afirmación.
