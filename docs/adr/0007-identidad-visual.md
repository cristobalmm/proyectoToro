# ADR 0007 — Identidad visual: temas por deporte

**Estado:** Aceptado

## Contexto
La app debe ser atractiva, no verse genérica ("vibecodeada") y tener elementos dinámicos.
El diseño aprobado está en el lienzo "proyectoToro — dirección visual".

## Decisión
1. **La identidad sale del mundo del usuario, no de la estética típica de apps fitness**
   (fondo negro + verde neón). Cada deporte aporta materiales, colores y formas.
2. **Temas por deporte.** La pantalla Hoy toma el tema del deporte con más minutos en la
   semana (`dominantSport` en `@coach/core`; empate → el registrado más recientemente).
   | Tema | Progreso hacia la meta | Paleta |
   |---|---|---|
   | `swimming` (por defecto) | Piscina que se llena de agua; la corchera marca la meta | Azulejo, agua, azul profundo |
   | `tennis` | Cancha de arcilla que se traza con tiza; completa = meta | Arcilla, tiza, amarillo pelota |
   Deportes sin tema propio usan el de natación hasta que se diseñe el suyo.
3. **Implementación con variables CSS**: `data-sport="…"` en el contenedor cambia
   `--page`, `--ink`, `--card`, `--btn`, etc. Tailwind las expone como clases
   (`bg-page`, `text-ink`, `bg-btn`). Los componentes no saben de temas: solo usan esas clases.
4. **Colores con significado fijo** (iguales en todos los temas): rojo boya `#D7263D`
   = no cumplido / honestidad; amarillo `#F4B942` = logros.
5. **Tipografía**: Big Shoulders Display para números y títulos (marcas pintadas en el borde
   de una piscina) e Instrument Sans para el texto. **Self-hosted** con `@fontsource`,
   así el build no depende de Google Fonts.
6. **Movimiento con propósito**: solo la ola del agua es ambiental; el resto responde a
   acciones (el agua sube y la tiza se traza al registrar, el tema cambia con transición).
   Todo respeta `prefers-reduced-motion`.
7. **Legibilidad**: el número de minutos nunca tapa la forma del progreso (en la cancha,
   el trazado ocupa la franja superior y el número la inferior).

## Consecuencias
- Agregar un deporte = definir su bloque de variables, su componente de progreso
  y su entrada en `sport-theme.ts`.
- Las pantallas de la fase 1 deben usar solo clases de tema (`bg-page`, `text-ink`…),
  nunca colores fijos, salvo los de significado fijo.

## Pantalla de carga (14 dic 2026)
Decisión del dueño: mientras carga una página se ve el toro centrado, llenándose **faceta por faceta** (cuernos, frente,
hocico y antiparras) con los colores del **tema activo**, en vez del esqueleto gris.
- Es una animación en ciclo, no un porcentaje: Next no sabe cuánto falta.
- El tema sale de la cookie `toro-theme`, que Hoy y Progreso guardan con el nombre del deporte que muestran (la vista
  previa no la toca). Se lee en el navegador al mostrar la carga, porque Next guarda en caché ese fallback. Sin cookie,
  natación. Ajustes y el login, que siempre van en natación, cargan en natación. La cookie solo dice el deporte que
  estabas viendo y se borra al cerrar sesión.
- Con "reducir movimiento", el toro aparece lleno y sin animación.
- Código: `components/brand/LoadingBull.tsx`, `components/nav/LoadingScreen.tsx` y las clases `.facet-*` de `globals.css`.
