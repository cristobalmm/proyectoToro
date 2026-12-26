# ADR 0045: Partir de a poco y conocer la app

Fecha: 26 dic 2026 · Estado: aceptada

## Contexto
La app nunca preguntaba la experiencia. A una cuenta nueva le propuso 60 minutos de gimnasio con sentadilla, press de
banca y hip thrust, sin decir cómo se hacen. Además, instalar la app, los avisos y los calendarios solo estaban en
Ajustes: nada los presentaba.

## Decisión
### 1. "¿Cómo partes?"
- Es la primera pregunta de Arma tu semana: **Recién empiezo** o **Ya entreno** (`profiles.experience`, migración 0026).
  Quien ya usaba la app queda en "Ya entreno": nada le cambia.
- Con "Recién empiezo", al marcar un deporte se proponen 30 min (trekking 60; tenis y fútbol duran lo que dura el
  partido). La persona puede cambiarlo.
- Se muestra una nota de salud corta, sin preguntar ni guardar ningún dato médico.

### 2. La etapa de partida (`isStarting`)
- Dura mientras haya **menos de 8 registros en los últimos 30 días** (o de 3 semanas de tu
  meta, si es de 1 o 2 días: 8 no cabrían). Se termina sola y vuelve si la persona deja de
  entrenar, sin que tenga que acordarse de cambiar Ajustes.
- El motor pone todo **suave**: sin exigentes ni sesión larga. La sesión lo explica (razón `starting`). Si la persona
  edita una sesión y la pone más intensa, se respeta, como siempre (ADR 0018); una que agrega parte en suave.
- La guía de fuerza usa máximo 4 ejercicios de 2 series y evita los de barra, salvo los que ya haya anotado.

### 3. Cómo se hace cada ejercicio
- Una frase por ejercicio, para todos. Abierta para quien recién empieza; para el resto, cerrada.

### 4. Funciones presentadas en Inicio (`nextTip`)
- **De a una** y en el orden en que sirven: instalar, avisos y, después del primer registro, calendario y Coach. "Ahora no"
  la descarta en ese teléfono. Mientras haya una, el recordatorio de peso espera.

## Alternativas descartadas
- **Nivel por deporte**: más exacto, pero alarga el primer formulario. Se puede sumar después.
- **Que el nivel dure hasta cambiarlo a mano**: el plan quedaría suave para siempre si la persona se olvida.
- **Tutorial de bienvenida**: se salta y explica cosas antes de que sirvan.
- **Videos**: dependen de sitios externos que pueden cambiar o desaparecer.

## Consecuencias
- Los números (30 min, 4 ejercicios, 8 sesiones) son criterio práctico, no salen de un estudio (investigación §8.5b).
- Sin la migración 0026 la app funciona igual y la pregunta no aparece.
- Lo descartado vive en el navegador: en otro teléfono la sugerencia aparece una vez más.
