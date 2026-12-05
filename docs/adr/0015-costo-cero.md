# ADR 0015 — Costo cero: motivación sin IA y conversación con un proveedor gratuito

**Estado:** Aceptado (cambia el proveedor de LLM previsto en ARCHITECTURE y AGENT)

## Contexto
El dueño del proyecto definió que la app debe costar **cero pesos**, sin excepciones. La fase 3 se había
pensado con la API de Claude, que cobra por uso (aunque Haiku 5.5 costaría centavos al mes). En diciembre de
2026 existen planes gratuitos sin tarjeta, pero cambian sus límites sin aviso y difieren en privacidad:
- **Groq**: plan gratuito sin tarjeta; al pasar el límite responde 429 y no cobra. Por contrato no entrena
  con los datos de la API; por defecto no los guarda (salvo registros de hasta 30 días para soporte y abuso,
  desactivables en "Data Controls").
- **Gemini**: plan gratuito sin tarjeta, pero en ese plan Google usa los datos para mejorar sus productos.
  Se descarta: la app maneja horarios, evaluaciones y entrenamiento.

## Decisión
1. **Primero sin IA (fase 3a)**: la tarjeta honesta después de cada sesión y la explicación de qué trabaja
   cada sesión salen de **plantillas y archivos de conocimiento** (`packages/core/knowledge/`) con fuentes.
   Son deterministas, verificables y gratis. Viven en `core` con tests, como toda la lógica del motor.
2. **Conversación después (fase 3b)**, con **Groq gratuito**, detrás de una interfaz de proveedor
   (`packages/agent`): cambiar de proveedor es cambiar un adaptador, no la app.
3. **El agente no es indispensable**: si se agota el límite gratuito o el proveedor falla, la app sigue
   funcionando completa. Solo el chat responde "no disponible por ahora".
4. **Mismas reglas de siempre**: el agente usa tools; nunca recibe la secret key ni escribe en la BD
   directamente; un plan solo se guarda si pasa `validatePlan` (CLAUDE.md). Se envían al proveedor solo los
   datos que la tool necesita, sin títulos de eventos del calendario (ADR 0003).
5. Se activa **Zero Data Retention** en la consola de Groq.

## Consecuencias
- Los modelos abiertos de Groq son algo menos capaces que Claude: se compensa con tools bien definidas y
  validación estricta del motor.
- Si algún día se acepta un costo mínimo, se agrega un adaptador de Claude sin cambiar el resto.
