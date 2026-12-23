"use client";

import type { CalendarKind } from "@coach/core";
import { useActionState, useEffect, useRef, useState } from "react";
import { addCalendar, type AddCalendarState } from "./actions";
import { KindOptions, kindHelp } from "./KindSelect";
import { orSaveFailure } from "@/lib/save-failure";
import { submitKeeping } from "@/lib/submit-keeping";

const addCalendarOrFail = orSaveFailure(addCalendar, (formError): AddCalendarState => ({ formError, at: Date.now() }));

export function AddCalendarForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState<AddCalendarState, FormData>(addCalendarOrFail, {});
  // Campos controlados: React 19 vacía los no controlados al terminar la acción, incluso con errores,
  // y obligaría a volver a copiar el link. El link nunca vuelve desde el servidor: vive solo aquí.
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<CalendarKind>("mixed");
  const labelRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state.at) return;
    if (state.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- patrón anterior a Next 16 (ADR 0033)
      setLabel("");
      setUrl("");
      setKind("mixed");
      return;
    }
    // Lleva el foco al primer campo con error.
    if (state.errors?.label) labelRef.current?.focus();
    else if (state.errors?.url) urlRef.current?.focus();
  }, [state]);

  const err = state.errors ?? {};
  const field = "mt-1 h-11 w-full rounded-xl border-[1.5px] bg-white px-3 text-base";

  return (
    <form action={action} onSubmit={submitKeeping(action, pending)} className="mt-5 flex flex-col gap-4" noValidate>
      <div>
        <label htmlFor="cal-label" className="text-[13px] font-semibold">
          Nombre
        </label>
        <input
          ref={labelRef}
          id="cal-label"
          name="label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={40}
          placeholder="Ej. Examen"
          aria-invalid={Boolean(err.label)}
          aria-describedby={err.label ? "cal-label-err" : undefined}
          className={`${field} ${err.label ? "border-buoy" : "border-line"}`}
        />
        {err.label && <p id="cal-label-err" className="mt-1 text-[13px]">{err.label}</p>}
      </div>

      <div>
        <label htmlFor="cal-kind" className="text-[13px] font-semibold">
          Tipo
        </label>
        <select
          id="cal-kind"
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as CalendarKind)}
          aria-invalid={Boolean(err.kind)}
          aria-describedby={err.kind ? "cal-kind-err cal-kind-help" : "cal-kind-help"}
          className={`${field} ${err.kind ? "border-buoy" : "border-line"}`}
        >
          <KindOptions />
        </select>
        <p id="cal-kind-help" className="mt-1 text-[13px] text-muted">{kindHelp(kind)}</p>
        {err.kind && <p id="cal-kind-err" className="mt-1 text-[13px]">{err.kind}</p>}
      </div>

      <div>
        <label htmlFor="cal-url" className="text-[13px] font-semibold">
          Link del calendario
        </label>
        <input
          ref={urlRef}
          id="cal-url"
          name="url"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="webcal://… o https://…"
          aria-invalid={Boolean(err.url)}
          aria-describedby={err.url ? "cal-url-err" : undefined}
          className={`${field} ${err.url ? "border-buoy" : "border-line"}`}
        />
        {err.url && <p id="cal-url-err" className="mt-1 text-[13px]">{err.url}</p>}
      </div>

      {state.formError && <p role="alert" className="text-[15px]">{state.formError}</p>}
      <p className="text-[15px]" aria-live="polite">
        {pending
          ? "Probando el link y actualizando tu plan…"
          : state.ok
            ? state.applied
              ? "Calendario conectado. Tu plan ya lo considera."
              : "Calendario conectado. Lo leeremos en unos minutos y tu plan se ajustará."
            : ""}
      </p>

      <button
        type="submit"
        aria-disabled={disabled || pending}
        disabled={disabled}
        onClick={(e) => pending && e.preventDefault()}
        className="h-[52px] rounded-2xl bg-btn font-semibold text-btn-text aria-disabled:opacity-60"
      >
        {pending ? "Conectando…" : "Conectar calendario"}
      </button>
    </form>
  );
}
