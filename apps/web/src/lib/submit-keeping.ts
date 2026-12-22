import { startTransition, type FormEvent } from "react";

/**
 * Para `onSubmit`, junto a `action`: envía lo que ves y deja el formulario como está.
 * Solo con `<form action>`, React 19 lo reinicia al terminar, también si hubo un error: las casillas y opciones vuelven a
 * como estaban al abrir (aunque sean controladas) y el segundo intento guardaría eso, no lo que elegiste. `action` se deja como
 * respaldo si tocas Guardar antes de que cargue el JavaScript: sin ella, el navegador pondría los datos en la dirección.
 */
export function submitKeeping(action: (data: FormData) => void, pending: boolean) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(data));
  };
}
