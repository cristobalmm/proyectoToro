"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";
import { confirmsDelete, DELETE_UNKNOWN, DELETE_WORD } from "@/lib/delete-account";
import { forgetEverything, forgetStorage } from "@/lib/leave-device";
import { submitKeeping } from "@/lib/submit-keeping";
import { deleteAccount, type DeleteState } from "./actions";

/**
 * La limpieza va aquí y no en un efecto: al cerrar la sesión, Next puede reemplazar la pantalla por la de entrar en la
 * misma respuesta, y un efecto de este formulario ya no correría.
 */
async function deleteAndLeave(prev: DeleteState, data: FormData): Promise<DeleteState> {
  let result: DeleteState;
  try {
    result = await deleteAccount(prev, data);
  } catch (e) {
    unstable_rethrow(e);
    // Puede haberse borrado y perderse solo la respuesta.
    forgetStorage();
    return { error: DELETE_UNKNOWN };
  }
  if (result.ok) {
    await forgetEverything();
    // Carga completa (no navegación interna): así tampoco queda nada en la memoria de la app.
    window.location.replace("/login?cuenta=borrada");
  }
  return result;
}

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteAndLeave, {});
  const [text, setText] = useState("");
  const busy = pending || Boolean(state.ok);

  return (
    <form action={action} onSubmit={submitKeeping(action, busy)} className="mt-8" noValidate>
      <label htmlFor="confirm-delete" className="text-[15px] font-semibold">
        Para confirmar, escribe {DELETE_WORD}
      </label>
      <input
        id="confirm-delete"
        name="confirm"
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        maxLength={20}
        aria-invalid={Boolean(state.error)}
        aria-describedby={state.error ? "confirm-delete-err" : undefined}
        className="mt-2 h-12 w-full rounded-[14px] border-[1.5px] border-line bg-white px-4 text-base"
      />
      {state.error && (
        <p id="confirm-delete-err" role="alert" className="mt-2 text-sm text-buoy">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !confirmsDelete(text)}
        className="mt-4 h-[52px] w-full rounded-2xl bg-buoy font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Borrando…" : "Borrar mi cuenta para siempre"}
      </button>
    </form>
  );
}
