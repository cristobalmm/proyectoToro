import Link from "next/link";
import type { ReactNode } from "react";
import { normalizeEmail } from "@/lib/auth/login-code";

export const metadata = { title: "Privacidad — proyectoToro" };

/** Cambiarla cada vez que cambie lo que se guarda o a quién se le envía. */
const UPDATED = "26 de diciembre de 2026";

/**
 * Qué datos guarda la app y quién los ve (ADR 0042). Pública: se puede leer antes de crear la cuenta.
 * Cada frase describe lo que hace el código hoy; si cambia el código, cambia esta página.
 */
export default function PrivacyPage() {
  // Se fija al compilar, igual que las NEXT_PUBLIC_*: después de cambiarla hay que hacer Redeploy.
  const contact = normalizeEmail(process.env.PRIVACY_CONTACT_EMAIL);

  return (
    <div data-sport="swimming" className="min-h-dvh bg-page text-ink">
      <main className="mx-auto max-w-[430px] px-6 pb-16 pt-12">
        <Link href="/" className="inline-flex h-11 items-center text-sm font-semibold underline-offset-4 hover:underline">
          Volver a Toro
        </Link>
        <h1 className="mt-2 font-display text-[40px] font-extrabold leading-none">Privacidad</h1>
        <p className="mt-3 text-[15px] leading-[1.45] text-muted">
          Toro guarda lo necesario para armar tu semana y mostrarte tu avance. No tiene publicidad, no vende datos y no usa
          herramientas para seguirte.
        </p>

        <Section title="Qué guardamos">
          <Item name="Tu cuenta">Tu correo y, si entras con Google, los datos básicos de tu perfil, como tu nombre.</Item>
          <Item name="Tu deporte">
            Si recién empiezas o ya entrenas, tus deportes, horarios y metas, tu plan fijo si lo registras, tus planes, y lo que registras: minutos, distancia, intensidad, ejercicios y
            rutas.
          </Item>
          <Item name="Tu cuerpo">Tu peso y estatura, solo si los escribes. Son opcionales.</Item>
          <Item name="Tus calendarios">
            Solo si los conectas: su nombre, y de cada evento, cuándo empieza y termina, de qué tipo es (por
            ejemplo, examen u ocupado) y el identificador que le da tu calendario. El título se lee para saber el tipo, pero no
            se guarda; queda un código que no permite leerlo. El link se guarda cifrado.
          </Item>
          <Item name="Tus avisos">Solo si los activas: la dirección que tu celular entrega para recibirlos.</Item>
          <Item name="Uso del Coach">
            Cuándo lo usaste y datos técnicos de la respuesta, como cuánto tardó. La conversación no se guarda en la app:
            queda en tu pestaña.
          </Item>
          <Item name="Intentos recientes">
            Contamos los códigos pedidos y los links de calendario probados, para frenar abusos. Se guardan sin tu correo a
            la vista, y después de un día ya no se usan y se van borrando.
          </Item>
        </Section>

        <Section title="Quién más los recibe">
          <Item name="Supabase y Vercel">Guardan la base de datos y hacen funcionar la app.</Item>
          <Item name="Google">Si entras con Google, confirma quién eres. Los códigos para entrar se envían con Gmail.</Item>
          <Item name="Groq">
            Solo si usas el Coach: recibe tus mensajes, tu nombre, tu plan y tus registros. También puede recibir que
            tienes un examen, que estás fuera o cuánto tiempo libre tienes un día. No recibe tu peso ni los títulos de tus
            calendarios. Groq dice que no guarda esos textos, salvo por hasta 30 días para revisar errores o abusos.
          </Item>
          <Item name="Apple, Google, Mozilla o Microsoft">
            Solo si activas los avisos: los hacen llegar a tu celular o computador. El texto viaja cifrado.
          </Item>
          <p>Estas empresas pueden tener sus servidores fuera de Chile.</p>
        </Section>

        <Section title="Quién puede verlos">
          <p>
            En la app, cada persona ve solo lo suyo. Quien administra Toro tiene acceso a la base de datos para mantenerla,
            así que técnicamente puede ver lo que está guardado.
          </p>
        </Section>

        <Section title="En tu celular">
          <p>
            Usamos cookies para mantener tu sesión y recordar detalles de la pantalla. Tu navegador también guarda los
            cambios de Ajustes que dejaste sin guardar, las sugerencias que descartaste y, mientras la pestaña siga abierta, tu
            conversación con el Coach.
          </p>
        </Section>

        <Section title="Corregir o borrar">
          <p>
            En Ajustes puedes cambiar tus deportes, horarios, plan fijo, metas y estatura, quitar un calendario con sus eventos, borrar un peso o
            apagar los avisos.
          </p>
          <p>
            Puedes{" "}
            <Link href="/configuracion/cuenta" className="font-semibold underline underline-offset-4">
              borrar tu cuenta
            </Link>{" "}
            y todo lo que registraste, cuando quieras. No se puede deshacer.
          </p>
          <p>
            Para pedir una copia de tus datos,{" "}
            {contact ? (
              <>
                escribe a{" "}
                <a href={`mailto:${contact}`} className="break-words font-semibold underline underline-offset-4">
                  {contact}
                </a>
                .
              </>
            ) : (
              "escríbele a la persona que te invitó a usar Toro."
            )}
          </p>
        </Section>

        <p className="mt-10 text-[13px] text-muted">Actualizado el {UPDATED}.</p>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="font-display text-[26px] font-extrabold leading-none">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 text-[15px] leading-[1.45]">{children}</div>
    </section>
  );
}

function Item({ name, children }: { name: string; children: ReactNode }) {
  return (
    <p>
      <strong className="font-semibold">{name}.</strong> {children}
    </p>
  );
}
