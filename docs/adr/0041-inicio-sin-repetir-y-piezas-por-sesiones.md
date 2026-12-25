# ADR 0041: Inicio sin repetir los días y piezas del toro por sesiones

- **Estado:** aceptado (25 dic 2026). Precisa ADR 0016 (carrusel), ADR 0030 (toro) y ADR 0031 (aro).

## Contexto
- Inicio decía los días entrenados tres veces: en el aro, en la primera lámina del carrusel y en la frase de la semana.
- Tenis, fútbol y gimnasio no tenían pieza propia en el toro. Quien solo juega tenis veía avanzar los cuernos y la
  cabeza, y nada de su deporte.

## Decisión
1. **El aro es el que cuenta los días.** La frase dice solo lo que falta y va junto a los días de la semana, que es de
   lo que habla. El carrusel conserva las tres láminas, pero parte con el esfuerzo y deja la constancia al final: ahí
   siguen la racha y su explicación (i).
2. **Tres piezas nuevas, por cantidad de sesiones** (5, 10, 25, 50, 100 y 200): una pelota clavada en el cuerno (tenis),
   una bufanda (fútbol) y una barra con discos (gimnasio y peso corporal, juntos).

## Por qué sesiones
En natación, trote y trekking hay una medida común (km o desnivel). En un partido no, y los kg del gimnasio solo existen
si se anotan los ejercicios. La sesión es lo único que siempre queda registrado y no premia alargar un partido (ADR 0037).

## Consecuencias
- Se calculan desde el historial, como las demás: quien ya jugaba parte con lo ganado, sin migración.
- Si se hizo el plan B del fútbol, cuenta el deporte que se hizo.
- Antes de su primer nivel la pieza no se dibuja en el toro, igual que las otras de cada deporte.
- La lámina de esfuerzo se actualiza cuando responde el servidor. Al tocar "Lo hice", lo que cambia al tiro es el aro y la
  frase.
