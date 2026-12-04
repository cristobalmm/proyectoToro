# ADR 0005 — Fuentes de datos: manual hoy, reloj inteligente mañana

**Estado:** Aceptado

## Contexto
Hoy el usuario no tiene reloj inteligente; quizás lo tenga en el futuro. La app debe
funcionar bien **sin** reloj y aprovechar más datos **si** lo tiene, sin rediseñarse.

## Decisión
1. **Configuración por usuario** (`profiles.data_sources`): `manual` (por defecto),
   y a futuro `strava`, `garmin`, `apple_health`, `health_connect`.
2. **Un solo formato de registro**: todo dato termina en `session_logs`. Los campos de reloj
   son opcionales (`avg_hr`, `max_hr`, `calories`, `pool_length_m`, `strokes`, `swolf`).
   Cada registro guarda su `source`.
3. **Adaptadores**: cada fuente es un adaptador que traduce su formato a `SessionLog`.
   El resto de la app (motor, agente, motivación) no sabe de dónde vino el dato.
4. **Métricas según datos disponibles**: `core` declara qué métrica requiere qué campos.
   Sin reloj: minutos, distancia, ritmo/100 m, RPE, frecuencia, racha.
   Con reloj: además zonas de frecuencia cardíaca, eficiencia de nado (SWOLF), tendencia de pulso.
5. **Honestidad sobre la precisión**: el agente sabe qué fuente originó cada dato y no
   afirma cosas que los datos no permiten ("sin pulsómetro no puedo saber tu zona de esfuerzo,
   pero según tu RPE fue una sesión moderada").

## Nota sobre integraciones futuras
- Una **PWA no puede leer Apple Health** (requiere app nativa). El camino más simple desde web
  es **Strava**: casi todos los relojes sincronizan con Strava, y Strava tiene API web.
- Health Connect (Android) también requiere app nativa.
- Por eso el primer adaptador con reloj sería `strava`; si después se necesita nativo,
  `core` y `agent` se reutilizan sin cambios (ADR 0001).

## Consecuencias
- El MVP solo implementa `manual`, pero el esquema y los tipos ya soportan el resto.
