# Setup — Fase 0

## 1. Local
Requisitos: Node 22 y pnpm (`corepack enable`).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local   # completar después del paso 2
pnpm dev                                       # http://localhost:3000
```

Comandos útiles: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## 2. Supabase
1. Crear un proyecto en https://supabase.com (región más cercana: São Paulo).
2. **SQL Editor** → ejecutar en orden `supabase/migrations/0001_init.sql` … `0005_rls_and_profiles.sql`.
   Cada migración nueva se ejecuta una sola vez, en orden.
3. Copiar a `apps/web/.env.local`:
   - **Project URL**: Project Settings → Data API (o botón *Connect*).
   - **Publishable key** (`sb_publishable_...`): Project Settings → **API Keys**.
     Si solo aparece *Create new API keys*, créalas. No uses la *secret key* aquí.
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
4. Verificar: `pnpm dev` y abrir http://localhost:3000/api/health →
   `{"app":"ok","database":"ok"}`.

5. **Login con Google** (gratis, ADR 0009):
   1. Entra a https://console.cloud.google.com y crea un proyecto (ej. `proyectoToro`).
   2. **APIs y servicios → Pantalla de consentimiento de OAuth** (Google Auth Platform):
      tipo **Externo**, nombre de la app `proyectoToro`, tu correo como soporte y contacto.
      Mientras esté en modo **Prueba**, solo pueden entrar los correos que agregues como
      *usuarios de prueba*: agrégate. Para que entre cualquiera, cámbiala a **En producción**
      (con solo nombre y correo no se pide verificación de Google).
   3. **Credenciales → Crear credenciales → ID de cliente de OAuth** → tipo **Aplicación web**.
      En **URIs de redireccionamiento autorizados** pega la *Callback URL* que muestra Supabase
      en *Authentication → Sign In / Providers → Google* (tiene la forma
      `https://<tu-proyecto>.supabase.co/auth/v1/callback`).
   4. Copia el **ID de cliente** y el **secreto** en Supabase → *Authentication → Sign In / Providers →
      Google*, activa el proveedor y guarda.
   5. Supabase → *Authentication → URL Configuration*:
      - **Site URL**: `http://localhost:3000` (luego, la URL de Vercel).
      - **Redirect URLs**: `http://localhost:3000/auth/callback` y `https://<tu-proyecto>.vercel.app/auth/callback`.
   6. **Entrar con código por correo** (ADR 0025, para la app instalada en iPhone):
      - **SMTP propio.** Desde el 3 de junio de 2026, los proyectos gratis nuevos de Supabase no pueden editar las
        plantillas de correo sin un SMTP propio. Con tu Gmail **personal** es gratis: activa la verificación en dos
        pasos y crea una [contraseña de aplicación](https://myaccount.google.com/apppasswords). Luego, en Supabase →
        *Authentication → Emails → SMTP Settings*: *Sender email* y *Username* = tu Gmail, *Host* = `smtp.gmail.com`,
        *Port* = `465` (si falla el envío, prueba `587`), *Password* = la contraseña de aplicación, sin espacios. Es un
        secreto: va solo en Supabase. Si cambias la contraseña de Google, deja de servir y hay que crear otra.
      - **Plantilla.** *Authentication → Emails → Templates* → **Magic link or OTP**. Asunto:
        `Tu código para entrar a Toro`. Cuerpo, para que muestre el código en vez del link:
        `<h2>Tu código para entrar a Toro</h2><p style="font-size:28px"><strong>{{ .Token }}</strong></p><p>Vence en 15 minutos. Si no lo pediste, ignora este correo.</p>`
      - **Código.** *Authentication → Sign In / Providers → Email*: **Email OTP Expiration** en `900` (15 minutos) y
        **Email OTP Length** en `8`. Un código más largo y que vence antes es más difícil de adivinar.
      - **Límites.** Con SMTP propio, Supabase parte en 30 correos por hora (se cambia en *Rate Limits*). Sin él son 2, y
        solo a correos del equipo del proyecto.
6. **SQL Editor** → ejecutar `0006_profile_name_from_google.sql` luego `0007_save_setup.sql`, `0008_explicit_grants.sql`, `0009_plans_and_checkin.sql`, `0010_event_category_exam_quiz.sql`, `0011_calendar_sync.sql`, `0012_day_adjustments.sql`, `0013_metrics_and_body.sql` y `0014_plan_v2.sql`. Puede ir antes o después de tu
   primer login con Google: un trigger actualiza el nombre cuando Google lo entrega.

7. **Secret key (para que el servidor arme tus planes)**: Supabase → *Project Settings → API Keys* →
   copia la **Secret key** (`sb_secret_...`) en `apps/web/.env.local` como `SUPABASE_SECRET_KEY=...`.
   Esta llave salta la seguridad por filas: **nunca** lleva `NEXT_PUBLIC_`, nunca va al código ni a GitHub.

8. **Clave para cifrar los links de calendario** (ADR 0013): genera una en tu computador con
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` y guárdala en
   `apps/web/.env.local` como `CALENDAR_ENCRYPTION_KEY=...`. Si la cambias, los calendarios conectados
   dejan de leerse y hay que volver a pegarlos. Sin ella, la app funciona pero no lee calendarios.

## 3. Vercel
1. https://vercel.com → **Add New → Project** → importar `cristobalmm/proyectoToro`.
2. **Root Directory**: `apps/web` (Vercel detecta Next.js y pnpm).
3. **Environment Variables**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   y `NEXT_PUBLIC_SITE_URL` (la URL de Vercel). Agrega también `SUPABASE_SECRET_KEY` y `CALENDAR_ENCRYPTION_KEY`, ambas marcadas como **Secret** (sensible).
   Si antes cargaste `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   bórrala y crea la nueva. Las variables `NEXT_PUBLIC_*` se fijan al compilar: después de
   cambiarlas, haz **Redeploy**. Sin ellas, la app responde 503 a propósito (falla cerrada).
4. Deploy → abrir `https://<tu-proyecto>.vercel.app/api/health` desde el celular.

Desde aquí, cada push a `main` despliega solo, y cada PR recibe una URL de preview.

Opcional: `PRIVACY_CONTACT_EMAIL` es el correo que se muestra en `/privacidad` para pedir una copia de los datos o borrar la
cuenta. Es público: usa uno que no te moleste mostrar. Sin él, la página dice que le escriban a quien los invitó. Se fija
al compilar: después de cambiarlo, haz **Redeploy**.

## 4. CI
`.github/workflows/ci.yml` corre lint, typecheck, tests y build en cada push y PR.
Si falla, el PR muestra ❌ antes de mergear.
