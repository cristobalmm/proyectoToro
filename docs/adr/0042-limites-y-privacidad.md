# ADR 0042 — Límite de intentos y página de privacidad

Fecha: 26 dic 2026 · Estado: propuesta (se acepta con el merge)

## Contexto
Quedaban tres pendientes antes de que otras personas usen la app:
- **Entrar con código.** Supabase limita `/verify` y `/otp`
  [por IP](https://supabase.com/docs/guides/auth/rate-limits), y desde nuestro servidor todas las personas salen con la IP
  de Vercel. Nada limitaba cuántos códigos se prueban o se piden para un mismo correo.
- **Links de calendario.** Cada link probado hace que nuestro servidor salga a internet, sin tope por cuenta.
- **Privacidad.** No había dónde leer qué se guarda ni quién lo recibe.

Al revisar apareció además una fuga: al pedir dos códigos seguidos, solo los correos **con** cuenta recibían el aviso "ya le
enviamos un código hace poco". Eso permitía averiguar quién tiene cuenta.

## Decisión
- **Los intentos se cuentan en la base** (`take_rate_limit`, migración 0025), en una sola transacción. En la memoria del
  servidor no sirve: en Vercel cada petición puede ir a otra máquina.

  | Qué | Por | Máximo |
  |---|---|---|
  | Pedir un código | correo | 5 por hora |
  | Probar un código | correo | 10 cada 15 minutos (lo que dura un código) |
  | Probar o releer un link de calendario | cuenta | 20 por hora |

- **Un intento rechazado no se anota**: insistir no alarga la espera.
- **El correo no se guarda**: se anota un HMAC hecho con la secret key. Lo de más de un día se borra en los usos siguientes.
- **Si el contador falla, se permite** y queda en el log. Un problema del contador no puede dejar a nadie fuera de su cuenta,
  y así la app funciona entre el merge y la migración.
- **El límite se revisa antes de llamar a Supabase** y cuenta igual para correos con y sin cuenta. Si salta el
  límite de Supabase o falla el envío, la pantalla muestra el texto de siempre y el detalle queda en el log: esos errores solo
  les pasan a correos con cuenta. Puede quedar una diferencia en cuánto demora la respuesta; no la medimos.
- **`/privacidad` es pública** y está enlazada desde Entrar y Ajustes. El correo de contacto va en `PRIVACY_CONTACT_EMAIL`, no
  en el código.

## Consecuencias
- Alguien que sepa tu correo puede gastar tus intentos y dejarte sin código por un rato. Entrar con Google no
  se ve afectado, aunque en la app instalada del iPhone abre Safari (ADR 0025).
- Quien llame directo a Supabase con la llave pública se salta nuestro límite, pero ahí Supabase sí ve su IP real y aplica el
  suyo.
- Todavía no hay un botón para borrar la cuenta: se pide por correo y se borra en Supabase (Authentication → Users), que
  arrastra todos sus datos.
- La página describe el código de hoy; no es una revisión legal.

## Alternativas descartadas
- **Un servicio externo (Redis):** otra cuenta y otra llave para algo que la base ya hace gratis.
- **Limitar por IP:** en una universidad o con datos móviles muchas personas comparten IP.
- **Bloquear si el contador falla:** más estricto, pero una falla dejaría a todos sin poder entrar con código.
