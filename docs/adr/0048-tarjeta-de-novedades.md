# ADR 0048: Tarjeta de novedades

Fecha: 26 dic 2026 · Estado: propuesta (se acepta con el merge)

## Contexto
La app cambia seguido y varias mejoras quedan en Ajustes, donde nadie las encuentra solo. El aviso "Hay una versión nueva"
pide recargar, pero no dice qué cambió.

## Decisión
1. **Una tarjeta se abre sola en Inicio** la primera vez que entras después de una actualización. Dice qué cambió y dónde
   está, y cada novedad lleva a su pantalla. Queda vista al cerrarla o al tocar una.
2. **Las novedades se escriben a mano** en `apps/web/src/lib/news.ts`, en el mismo pull request que el cambio. Un arreglo
   interno no lleva: sin novedad nueva, no hay tarjeta.
3. **Máximo 3**, las más nuevas. Quien no entró en semanas ve un resumen, no un historial.
4. **Una cuenta nueva no ve novedades** anteriores a ella: para esa persona todo es nuevo, y ya tiene las sugerencias del
   ADR 0045.
5. **Lo visto se guarda en el navegador**, por cuenta, como esas sugerencias. No necesita migración.

## Alternativas descartadas
- **Generar el texto desde los commits**: están en inglés y hablan del código, no de lo que puedes hacer.
- **Guardar lo visto en la base**: la tarjeta no se repetiría en un segundo dispositivo, pero suma una migración y una
  escritura para algo que se cierra con un toque.
- **Una tarjeta más dentro de Inicio**: abajo no se ve, y arriba empuja la sesión de hoy.

## Consecuencias
- En otro teléfono, o si se borran los datos del navegador, la tarjeta aparece una vez más.
- Quien armó su semana el mismo día en que sale una novedad no la ve: se compara por día.
- Si una novedad depende de una migración, hay que correrla apenas se hace el merge: la tarjeta la anuncia igual.
