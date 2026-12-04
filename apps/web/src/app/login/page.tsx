import { BullLogo } from "@/components/brand/BullLogo";
import { signInWithGoogle } from "./actions";
import { GoogleButton } from "./GoogleButton";

type Props = { searchParams: Promise<{ error?: string }> };

export const metadata = { title: "Entrar — proyectoToro" };

const ERRORS: Record<string, string> = {
  google: "No se pudo iniciar sesión con Google. Inténtalo de nuevo.",
  link: "La sesión con Google no se completó. Inténtalo de nuevo.",
  config: "El inicio de sesión no está disponible por un problema de configuración. Inténtalo más tarde.",
};

export default async function LoginPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const message = error ? (ERRORS[error] ?? ERRORS.google) : null;

  return (
    <div data-sport="swimming" className="min-h-dvh bg-page text-ink">
      <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col">
        <div className="surface-tiles relative h-[300px] overflow-hidden border-b-[6px] border-white">
          {/* El toro pintado en la pared de la piscina */}
          <BullLogo size={92} className="absolute left-5 top-8 text-[#0b3a53]" lens="#2a9dbf" hole="#e9f2f4" />
          <div className="absolute inset-x-0 top-[148px] flex h-3 items-center gap-[3px] px-1.5" aria-hidden="true">
            {Array.from({ length: 20 }, (_, i) => (
              <span key={i} className={`h-2.5 flex-1 rounded-full ${i % 5 === 0 ? "bg-buoy" : "bg-white"}`} />
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[110px] bg-[#8ed3e6]" aria-hidden="true">
            <svg className="animate-wave absolute -top-2.5 left-0 h-3 w-[200%]" viewBox="0 0 800 12" preserveAspectRatio="none">
              <path d="M0 6 Q40 0 80 6 T160 6 T240 6 T320 6 T400 6 T480 6 T560 6 T640 6 T720 6 T800 6 V12 H0Z" fill="#8ed3e6" />
            </svg>
          </div>
          <h1 className="absolute bottom-7 left-6 font-display text-[60px] font-extrabold leading-none text-[#0b3a53]">
            proyectoToro
          </h1>
        </div>

        <div className="px-6 pb-10 pt-8">
          <p className="mb-8 text-[17px] leading-[1.45]">
            Planifica tu semana deportiva y mira tu avance real, sin adornos.
          </p>
          <form action={signInWithGoogle}>
            <GoogleButton />
          </form>
          {message && (
            <p className="mt-3 text-sm text-buoy" role="alert" aria-live="assertive">
              {message}
            </p>
          )}
          <p className="mt-3 text-sm text-muted">Usamos tu cuenta de Google solo para identificarte: nombre y correo.</p>
        </div>
      </main>
    </div>
  );
}
