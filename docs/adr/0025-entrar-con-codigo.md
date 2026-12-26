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
  enviamos un código"). El límite de envío de Supabase también: solo le pasa a correos con cuenta, así que se responde
  con el mismo texto (corregido en el ADR 0042: antes decía "ya le enviamos uno hace poco" y eso delataba la cuenta).
- En la app instalada el código va primero y Google queda como opción secundaria (con la explicación). En el
  navegador, Google primero, como antes.
- Lógica pura (limpiar correo y código, traducir errores) en `lib/auth/login-code.ts`, con tests. Una sola acción
  de servidor (`codeLogin`) con tres intenciones: enviar, verificar y volver a empezar.

## Consecuencias
- El dueño cambia la plantilla **Magic link or OTP** de Supabase para que muestre `{{ .Token }}` (SETUP §2).
- **Hace falta un SMTP propio desde ya** (corregido el 22 dic 2026; antes decía que bastaba el correo gratis de Supabase
  y que el SMTP propio quedaba para la fase 5). Desde el 3 de junio de 2026, Supabase
  [no deja editar las plantillas](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier)
  en proyectos gratis nuevos sin SMTP propio. Se usa el Gmail personal del dueño con una contraseña de aplicación:
  gratis (ADR 0015) y sin dominio propio. Los códigos salen desde ese correo, así que para abrir la app a más personas
  (fase 5) conviene un remitente propio de la app.
- `signInWithOtp` y `verifyOtp` corren en el servidor: Supabase limita los intentos por la IP de Vercel, no por la
  de cada persona. Por eso el código es de 8 dígitos y vence en 15 minutos. Alguien que sepa el correo del dueño
  puede hacer que le lleguen códigos no pedidos y gastar el límite de envío (30 por hora al activar un SMTP propio; no
  entra, pero molesta). Antes de abrir la app a más personas (fase 5): un límite propio por correo (hecho: ADR 0042).
- La sesión que quedó dentro de la hoja de Safari no sirve para la app: hay que cerrar la hoja (X), abrir la app desde
  el ícono y entrar con el código.
