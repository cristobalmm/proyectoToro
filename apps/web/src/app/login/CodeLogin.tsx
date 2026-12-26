"use client";

import { useActionState, useEffect, useRef } from "react";
import { codeLogin, type CodeState } from "./actions";

const field =
  "h-12 w-full rounded-[14px] border-[1.5px] border-line bg-white px-4 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const primary =
  "h-12 w-full rounded-[14px] bg-card text-base font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-70";

/**
 * Entrar con un código por correo (ADR 0025), en dos pasos: correo → código. Todo pasa en esta ventana, así que en
 * la app instalada del iPhone no se abre Safari.
 */
export function CodeLogin({ primaryStyle }: { primaryStyle: boolean }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(codeLogin, { step: "email" });
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.step === "code") codeRef.current?.focus();
  }, [state]);

  const button = primaryStyle
    ? primary
    : "h-12 w-full rounded-[14px] border-[1.5px] border-line text-base font-semibold text-ink transition-transform active:scale-[0.98] disabled:opacity-70";

  if (state.step === "code") {
    const { email, error, notice } = state;
    return (
      <form key="code" action={action} className="flex flex-col gap-2.5">
        <p id="login-code-hint" className="text-[15px] leading-[1.45]">
          {notice ?? (
            <>
              Si <strong>{email}</strong> tiene cuenta en Toro, te enviamos un código (revisa también spam). Vence en 15
              minutos. Si ya habías pedido uno hace poco, usa ese.
            </>
          )}
        </p>
        <p id="login-code-new" className="text-[15px] font-semibold leading-[1.45]">
          ¿Es tu primera vez? No te va a llegar: entra con Google. También sirve si tienes cuenta y el código no llega.
        </p>
        <input type="hidden" name="email" value={email} />
        <label htmlFor="login-code" className="text-[13px] font-semibold">
          Código
        </label>
        <input
          ref={codeRef}
          id="login-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 \-]*"
          maxLength={12}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={`login-code-hint login-code-new${error ? " login-code-err" : ""}`}
          className={`${field} text-center font-display text-2xl tracking-[0.3em]`}
        />
        {error && (
          <p id="login-code-err" role="alert" className="text-sm text-buoy">
            {error}
          </p>
        )}
        <button type="submit" name="intent" value="verify" disabled={pending} className={primary}>
          {pending ? "Un momento…" : "Entrar"}
        </button>
        <button
          type="submit"
          name="intent"
          value="restart"
          formNoValidate
          disabled={pending}
          className="h-11 text-sm text-muted underline underline-offset-4"
        >
          Usar otro correo o pedir otro código
        </button>
      </form>
    );
  }

  const { error } = state;
  return (
    <form key="email" action={action} className="flex flex-col gap-2.5">
      <label htmlFor="login-email" className="text-[13px] font-semibold">
        Tu correo
      </label>
      <input
        id="login-email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        defaultValue={state.email}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "login-email-err" : undefined}
        className={field}
      />
      {error && (
        <p id="login-email-err" role="alert" className="text-sm text-buoy">
          {error}
        </p>
      )}
      <button type="submit" name="intent" value="send" disabled={pending} className={button}>
        {pending ? "Enviando…" : "Enviarme un código"}
      </button>
    </form>
  );
}
