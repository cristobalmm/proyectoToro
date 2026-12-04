/** Saludo del encabezado. Ajustes y Salir viven en la barra inferior y en la pantalla Ajustes. */
export function AccountMenu({ name }: { name: string }) {
  return <p className="pb-1 text-sm text-muted">Hola, {name}</p>;
}
