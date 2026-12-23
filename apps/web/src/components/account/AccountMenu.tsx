/** Saludo del encabezado. Ajustes y Salir viven en la barra inferior y en la pantalla Ajustes. */
export function AccountMenu({ name }: { name: string }) {
  return <p className="truncate text-sm text-muted">Hola, {name}</p>;
}
