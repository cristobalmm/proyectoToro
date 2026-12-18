# ADR 0025: Entrar con un código por correo (app instalada)

- **Estado:** aceptado (18 dic 2026), fase de experiencia de uso (UX-1a).

## Contexto
- En el iPhone, con la app instalada, ir a otro dominio (Google) abre una hoja de Safari dentro de la app, con barra
  y una X. Al volver de Google la app queda dentro de esa hoja: se ve "como Safari". Es un comportamiento de iOS con
  las PWA, no del manifest (que está bien: `standalone`, `scope: "/"`).
- La app instalada además guarda sus datos aparte de Safari: lo que pasa en esa hoja no siempre llega a la app.

## Decisión
- Agregar **entrar con un código por correo** (8 dígitos, vence en 15 minutos: se configura en Supabase) (Supabase `signInWithOtp` + `verifyOtp` con
  `type: "email"`). Se escribe dentro de la app: nunca se sale de ella.
- Supabase une automáticamente las identidades con el mismo correo: entrar con código al correo de Google deja en la
  misma cuenta.
- Solo para cuentas que ya existen (`shouldCreateUser: false`): por correo no se crean cuentas. La primera vez se
  entra con Google.
- No se revela si un correo tiene cuenta: al pedir el código la respuesta es la misma ("si tiene cuenta, te
  enviamos un código"). El límite de envío también: solo le pasa a correos con cuenta, así que se responde como
  enviado ("si tiene cuenta, ya le enviamos uno hace poco").
- En la app instalada el código va primero y Google queda como opción secundaria (con la explicación). En el
  navegador, Google primero, como antes.
- Lógica pura (limpiar correo y código, traducir errores) en `lib/auth/login-code.ts`, con tests. Una sola acción
  de servidor (`codeLogin`) con tres intenciones: enviar, verificar y volver a empezar.

## Consecuencias
- El dueño cambia la plantilla **Magic Link** de Supabase para que muestre `{{ .Token }}` (SETUP §2).
- El servicio de correo gratis de Supabase permite 2 correos por hora y solo a correos del equipo del proyecto.
  Sirve para el dueño; antes de abrir la app a más personas hace falta un SMTP propio (fase 5).
- `signInWithOtp` y `verifyOtp` corren en el servidor: Supabase limita los intentos por la IP de Vercel, no por la
  de cada persona. Por eso el código es de 8 dígitos y vence en 15 minutos. Alguien que sepa el correo del dueño
  puede gastar los 2 correos por hora del SMTP gratis (no entra, pero molesta). Antes de abrir la app a más
  personas (fase 5): SMTP propio y un límite propio por correo.
- La sesión que quedó dentro de la hoja de Safari no sirve para la app: hay que cerrar la hoja (X), abrir la app desde
  el ícono y entrar con el código.
