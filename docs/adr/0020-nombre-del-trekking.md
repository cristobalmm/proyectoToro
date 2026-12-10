# ADR 0020 — Nombre del trekking: comparar el mismo cerro

**Estado:** Aceptado (9 dic 2026).

## Contexto
El dueño pidió (9 dic 2026) poder registrar el nombre del trekking ("Cerro Manquehue") para comparar si subió el
mismo cerro en menos tiempo. Hoy cada registro guarda solo el **tiempo total** de la salida: subida, bajada y pausas.
Comparar dos salidas por senderos distintos del mismo cerro, o con un almuerzo largo en la cumbre, daría un
"récord" engañoso, y la regla del proyecto es la honestidad estricta.

Decisiones del dueño (9 dic 2026):
- **Nombre:** texto libre con sugerencias de los nombres que ya usó (mismo patrón que los ejercicios del gimnasio,
  ADR 0019), en vez de una lista de "mis rutas" que obliga a un paso extra en Ajustes.
- **Cuándo se comparan:** mismo nombre **y** ruta parecida. Si ambas salidas tienen distancia, o ambas tienen
  desnivel, y difieren más de 10%, no se comparan.
- **Dónde:** en la tarjeta después de la sesión (fase 3a-6). Un historial por cerro queda para más adelante.
- **Orden:** antes de los temas visuales (deportes 3/5).

## Decisión
1. **Dato:** `session_logs.route_name` (migración 0017), solo en trekking, de 1 a 60 caracteres, sin espacios
   sobrantes. Se guarda como lo escribiste. No hay tabla de rutas: el nombre es la ruta.
2. **Mismo cerro:** se reconoce en `@coach/core` con `routeKey`, que ignora mayúsculas, tildes y espacios
   ("cerro manquehue" = "Cerro Manquéhue"). No quita palabras: "Manquehue" y "Cerro Manquehue" son distintos; las
   sugerencias evitan escribirlo de dos formas.
3. **Ruta parecida** (`comparableRoute`): solo se descarta cuando ambos registros tienen el dato y difieren más de
   10% (`ROUTE_TOLERANCE`) respecto del mayor. Si falta un dato, se compara igual, pero la tarjeta dice que no se pudo
   confirmar que fuera la misma ruta (`assumed`).
4. **Comparación** (`routeComparison`): contra tu mejor tiempo entre las salidas comparables de días **anteriores**
   (nunca consigo misma ni con el mismo día). Resultados: primera vez, rutas distintas (no se compara) o diferencia
   con tu mejor vez. Siempre con la aclaración de que es el tiempo total, con pausas y bajada.
5. **Lectura:** una consulta aparte con tus trekkings con nombre (hasta 500, sin límite de fecha), que sirve para la
   comparación y para las sugerencias (un nombre por cerro, el más reciente primero, máximo 20). Si falla, la tarjeta
   no compara y no hay sugerencias; Hoy sigue funcionando.
6. **Corregir un registro** (`edit_week_plan`): si deja de ser trekking, el nombre se borra.

## Consecuencias
- Comparar el tiempo de subida (sin bajada ni pausas) exigiría registrar más datos o un reloj (ADR 0005). Queda
  fuera de alcance; el texto de la tarjeta lo deja claro.
- Corregir el nombre de un registro ya guardado se hace registrándolo de nuevo ("Lo hice" reemplaza el registro).
- Un historial por cerro (lista de salidas con fecha y tiempo) puede construirse sobre `routeComparison` más adelante.
