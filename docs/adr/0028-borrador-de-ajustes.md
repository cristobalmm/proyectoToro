# ADR 0028 — Borrador de Ajustes y formularios que no se reinician

Fecha: 22 dic 2026 · Estado: aceptada

## Contexto
En "Arma tu semana" los cambios se perdían sin aviso al salir sin tocar Guardar (UX-2, fricción 3). Al probarlo
apareció algo peor: tras un error (sin señal, por ejemplo), React 19 reinicia los `<form action>`, las casillas
volvían a lo antiguo y el segundo "Guardar" guardaba eso.

## Decisión
- **Borrador en el teléfono** (`lib/setup-draft.ts`, `localStorage`, una clave por cuenta). Al volver a Ajustes está lo
  que cambiaste, con "Tienes cambios sin guardar" y "Descartar". Se guarda solo con el botón: no hay autoguardado,
  porque cada guardado rehace el plan de la semana.
- `localStorage` y no `sessionStorage`: iPhone cierra las apps web en segundo plano y se perdería.
- Se aplica solo lo que cambiaste tú sobre lo guardado ahora. Si aceptaste subir la meta en Inicio, se conservan ambas.
- Los formularios con casillas u opciones agregan `onSubmit={submitKeeping(...)}` a su `action`, para enviar siempre lo
  que se ve en pantalla.

## Consecuencias
- El borrador no pasa a otros dispositivos.
- Cerrar sesión no lo borra; otra cuenta en el mismo teléfono no lo ve en la app.
