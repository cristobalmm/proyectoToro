# ADR 0044: La primera vez en Toro

Fecha: 26 dic 2026 · Estado: aceptada

## Contexto
Al recorrer la app con una cuenta nueva, antes de invitar a otras personas, aparecieron dos tropiezos en los primeros
minutos:
- Quien no tiene cuenta y pide un código se queda esperando un correo que nunca llega: por correo no se crean cuentas
  (ADR 0025) y no se puede decir "ese correo no tiene cuenta" sin revelar quién usa la app.
- Quien arma su semana cuando ya no quedan días en sus horarios (un sábado, con horarios de lunes a viernes) veía "Hoy
  descansas" y "Revisa tus horarios en Ajustes", como si hubiera hecho algo mal.

## Decisión
- **Entrar pregunta "¿Primera vez en Toro?"** y separa las dos puertas: Google (crea la cuenta) y código (para quien ya
  tiene). Al pedir un código, siempre se agrega "¿Es tu primera vez? No te va a llegar: entra con Google". Es el
  mismo texto para todos los correos, así que no revela nada.
- El código va primero **solo en el iPhone con la app instalada**, que es donde Google abre una hoja aparte. Ahí se
  explican los pasos para crear la cuenta. En Android con la app instalada, Google va primero.
- **Inicio dice cuándo parte el plan** (`startsOn`): si armaste tu semana en esta, sin sesiones ni registros, muestra "Tu
  semana está lista" con la fecha del lunes, y ofrece agregar una sesión para partir antes.
- En Arma tu semana, los errores del servidor desaparecen cuando cambias lo que enviaste.

## Alternativas descartadas
- **Crear cuentas también con el código** (`shouldCreateUser: true`): cualquiera podría hacer que Toro le escriba a
  correos ajenos, desde el Gmail del dueño y gastando su límite de envíos.
- **Mostrar ya el plan de la semana siguiente**: el plan se arma el lunes con lo que registraste y tu calendario;
  adelantarlo pide guardar dos semanas a la vez. Se puede ver más adelante.

## Consecuencias
- La meta de esa primera semana sigue siendo la del ADR 0029 (1 día si partes de viernes a domingo), aunque el plan no
  tenga sesiones: sumar una es opcional y cuenta. "Ver semana pasada" dirá "0 de 1 día" el lunes siguiente si no sumas nada.
