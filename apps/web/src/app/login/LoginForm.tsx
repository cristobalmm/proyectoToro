"use client";

import { useActionState, useState } from "react";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ linkError }: { linkError: boolean }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(sendMagicLink, { status: "idle" });
  const [editing, setEditing] = useState(false);

  if (state.status === "sent" && !editing) {
    return (
      <div aria-live="polite">
        <h2 className="font-display text-[30px] font-extrabold leading-none">Revisa tu correo</h2>
        <p className="mt-3 text-[15px] leading-[1.5]">
          Te mandamos un link a <strong className="font-semibold">{state.email}</strong>. Ábrelo en{" "}
          <strong className="font-semibold">este mismo navegador</strong> para entrar.
        </p>
        <p className="mt-2 text-sm text-muted">Si no aparece en un par de minutos, revisa la carpeta de spam.</p>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-6 h-11 rounded-[14px] border-[1.5px] border-line bg-white px-4 text-sm font-medium"
        >
          Usar otro correo
        </button>
      </div>
    );
  }

  const error = state.status === "error" ? state.message : linkError ? "Ese link expiró o ya se usó. Pide uno nuevo." : null;
  const defaultEmail = state.status !== "idle" ? state.email : "";

  return (
    <form action={(fd) => { setEditing(false); formAction(fd); }} noValidate>
      <label htmlFor="email" className="block text-sm font-semibold">
        Tu correo
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={defaultEmail}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "email-error" : undefined}
        placeholder="nombre@correo.cl"
        className="mt-2 h-12 w-full rounded-[14px] border-[1.5px] border-line bg-white px-4 text-base text-ink placeholder:text-muted/70 aria-[invalid=true]:border-buoy"
      />
      {error && (
        <p id="email-error" className="mt-2 text-sm text-buoy" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="mt-5 h-12 w-full rounded-[14px] bg-card text-base font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-70"
      >
        {pending ? "Enviando…" : "Enviarme el link"}
      </button>
      <p className="mt-3 text-sm text-muted">Sin contraseñas: entras con el link que te llega al correo.</p>
    </form>
  );
}
