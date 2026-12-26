# ADR 0043 — Borrar la cuenta desde la app

Fecha: 26 dic 2026 · Estado: propuesta (se acepta con el merge)

## Contexto
Hasta ahora, borrar una cuenta exigía que el dueño entrara a Supabase. Cada persona debe poder irse sola.

## Decisión
- **Pantalla propia** (`/configuracion/cuenta`), enlazada desde Privacidad. Dice qué se borra y pide escribir BORRAR: un toque sin
  querer no basta.
- **Se borra el usuario de Supabase Auth** con la secret key. El id sale de la sesión, nunca del formulario. Todas las tablas
  cuelgan de `profiles` con `on delete cascade`, así que se borra todo en una transacción, o nada. No hace falta migración.
- **También se limpia el dispositivo**: sesión, cookies, avisos, conversación del Coach y borradores.
- **Borrado inmediato**, sin período de gracia: es más simple y cumple lo que dice el botón.

## Consecuencias
- No se puede deshacer. Volver a entrar con Google crea una cuenta vacía.
- Una tabla nueva con datos de una persona tiene que borrarse en cascada, o esta promesa deja de ser cierta.
- Los contadores de intentos (ADR 0042) no se borran con la cuenta: no llevan el correo y se limpian después de un día.

## Alternativas descartadas
- **Desactivar y borrar después de 30 días:** pide otra tarea diaria y guarda datos de alguien que pidió borrarlos.
- **Pedir otro código por correo antes de borrar:** más seguro si alguien toma tu celular desbloqueado, pero depende de que
  llegue el correo. Se puede agregar si la app crece.
