import Link from "next/link";
import { signOut } from "@/app/auth/actions";

/** Saludo, ajustes y cerrar sesión. Usa colores del tema activo. */
export function AccountMenu({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-end">
      <p className="text-sm text-muted">Hola, {name}</p>
      <div className="flex items-center gap-3">
        <Link href="/configuracion" className="flex h-11 items-center text-sm font-semibold text-ink underline-offset-4 hover:underline">
          Ajustes
        </Link>
        <form action={signOut}>
          <button type="submit" className="h-11 text-sm text-muted underline-offset-4 hover:underline">
            Salir
          </button>
        </form>
      </div>
    </div>
  );
}
