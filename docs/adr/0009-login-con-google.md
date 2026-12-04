# ADR 0009 — Login con Google en vez de link mágico

**Estado:** Aceptado. Reemplaza el punto 1 del ADR 0008 (el resto de ese ADR sigue vigente).

## Contexto
El link mágico necesita enviar correos. El servicio de correo incluido en Supabase solo entrega
a los miembros de la organización del proyecto; para llegar a cualquier correo hace falta un
proveedor SMTP propio. Además, en un iPhone el link del correo se abre en Safari y no en la PWA
instalada, lo que rompe el flujo PKCE (el link debe abrirse en el mismo navegador).

Requisito del dueño del proyecto: que todo el proceso sea gratis dentro de lo posible.

## Decisión
- **"Continuar con Google"** (Supabase Auth, `signInWithOAuth({ provider: "google" })`).
- Sin envío de correos: no se necesita SMTP ni dominio propio. Costo: cero.
- El callback (`/auth/callback`) y el middleware del ADR 0008 no cambian.
- El nombre del perfil se toma del primer nombre que entrega Google (migración `0006`).
- El botón es de texto ("Continuar con Google"), sin reproducir el logo de Google.

## Alternativas descartadas
| Opción | Por qué no |
|---|---|
| Link mágico + SMTP gratuito (Brevo) | Funciona y es gratis, pero suma un proveedor, puede caer en spam sin dominio propio y falla en la PWA de iPhone |
| Correo y contraseña | También necesita correos (confirmación y recuperación de contraseña) |

## Consecuencias
- Solo pueden entrar personas con cuenta de Google.
- Requiere configurar un cliente OAuth en Google Cloud (gratis). Ver `docs/SETUP.md`.
- Si en el futuro se quiere aceptar cualquier correo, se puede sumar el link mágico con SMTP propio
  sin tocar el resto: el callback ya soporta ambos.
