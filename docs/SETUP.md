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
2. **SQL Editor** → ejecutar en orden `supabase/migrations/0001_init.sql` … `0004_ics_calendars.sql`.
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

> RLS todavía no está activado (fase 1). Mientras tanto no cargues datos personales reales.

## 3. Vercel
1. https://vercel.com → **Add New → Project** → importar `cristobalmm/proyectoToro`.
2. **Root Directory**: `apps/web` (Vercel detecta Next.js y pnpm).
3. **Environment Variables**: las mismas dos de Supabase.
4. Deploy → abrir `https://<tu-proyecto>.vercel.app/api/health` desde el celular.

Desde aquí, cada push a `main` despliega solo, y cada PR recibe una URL de preview.

## 4. CI
`.github/workflows/ci.yml` corre lint, typecheck, tests y build en cada push y PR.
Si falla, el PR muestra ❌ antes de mergear.
