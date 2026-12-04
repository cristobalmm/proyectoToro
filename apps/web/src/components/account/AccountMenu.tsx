import { signOut } from "@/app/auth/actions";

/** Saludo + cerrar sesión. Usa colores del tema activo. */
export function AccountMenu({ name }: { name: string }) {
  return (
    <form action={signOut} className="flex flex-col items-end">
      <p className="text-sm text-muted">Hola, {name}</p>
      <button type="submit" className="h-11 text-sm font-semibold text-ink underline-offset-4 hover:underline">
        Cerrar sesión
      </button>
    </form>
  );
}
