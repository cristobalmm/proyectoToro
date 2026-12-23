# ADR 0030 — Los logros arman un toro

Fecha: 22 dic 2026 · Estado: aceptada
Cambia cómo se muestran los logros del ADR 0022; los hitos y sus umbrales son los mismos.

## Contexto
Los logros eran una lista de textos con una estrella, al final de Progreso (UX-2, fricción 11), y no daban ganas de volver.
El dueño pidió algo original y propio del toro, no medallas genéricas.

## Decisión
Hay **un solo toro que se arma con lo que entrenas**. Cada familia de hitos es una pieza, y cada hito ganado la cambia:

| Pieza | Familia | Qué cambia con cada nivel |
|---|---|---|
| Cuernos | Racha de semanas | Crecen y suman un anillo dorado (6) |
| Cabeza | Horas totales | Se enciende una faceta (7) |
| Antiparras | Km nadados | Los lentes se llenan de agua (6) |
| Cintillo | Km trotados | Se pinta un tramo (6) |
| Cencerro | Desnivel en trekking | Se llena de abajo hacia arriba (5) |

- **El nivel es la cantidad de hitos ganados** de la familia (`bullParts` en `@coach/core`). Sigue saliendo del historial:
  no se guarda nada y, si borras un registro, la pieza baja con él.
- **No castiga:** cortar la racha no achica los cuernos, porque sus hitos ya se ganaron. Cambiar la meta sí
  puede cambiarlos (la racha se mide con la meta actual, ADR 0022), y la app lo dice.
- **No muestra como falta lo que no practicas:** los accesorios de un deporte no se dibujan hasta su primer nivel, y la app explica que
  aparecen al anotar distancia o desnivel. Tampoco hay un total del tipo "8 de 30".
- **Va primero en Progreso**, abierto en la pieza más cerca de subir: la de mayor proporción de avance (`closestPart`),
  que permite comparar semanas con horas o km. Sin ningún avance no se dice que algo está "más cerca".
- **Con el historial cortado no hay toro**, porque no se puede afirmar su nivel (ADR 0022). Queda la racha y su siguiente hito.
- El dibujo es decorativo para lectores de pantalla: pieza, nivel y avance van siempre en texto.

- **Se celebra al ganarla:** el resumen de la sesión muestra el toro como estaba y la pieza sube a la vista (`bullSteps`).
  Al volver a abrir el resumen, al corregir una sesión ya hecha o con "reducir movimiento", no se anima. Muestra el toro de ese momento, no el de hoy.
- **Inicio muestra la próxima pieza** en una fila bajo los días, si ya hay algún avance hacia ella.

## Alternativas descartadas
- **Un toro distinto por logro:** son 30 dibujos, y la mayoría se vería bloqueada para siempre si no haces ese deporte.
- **Medallas o puntos con niveles de usuario:** es lo genérico que se quería evitar.

## Consecuencias
- Agregar un umbral en `ACHIEVEMENTS` agrega un nivel: hay que revisar el dibujo de esa pieza (`AchievementBull`).
- Tenis, fútbol y gimnasio suman a la cabeza por sus horas y a los cuernos por la racha, sin pieza propia.
- Inicio lee ahora el historial completo (columnas mínimas, hasta 5.000 registros) en cada carga, en paralelo con lo demás.
  Antes lo hacía solo si había una sesión registrada esa semana.
