"use client";

import type { CalendarKind } from "@coach/core";
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { normalizeIcsUrl } from "@/lib/calendar/ics-url";
import { KIND_INFO } from "@/lib/calendar/input";
import { orSaveFailure } from "@/lib/save-failure";
import { submitKeeping } from "@/lib/submit-keeping";
import { addCalendar, type AddCalendarState } from "./actions";
import { HowTo } from "./HowTo";
import { KindOptions, kindHelp } from "./KindSelect";

const addCalendarOrFail = orSaveFailure(addCalendar, (formError): AddCalendarState => ({ formError, at: Date.now() }));

const never = () => () => {};
const canReadClipboard = () => typeof navigator.clipboard?.readText === "function";

/** Basta con pegar el link: el nombre y el tipo se proponen al leer el calendario (ADR 0046). */
export function AddCalendarForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState<AddCalendarState, FormData>(addCalendarOrFail, {});
  // Campos controlados: React 19 vacía los no controlados al terminar la acción, incluso con errores,
  // y obligaría a volver a copiar el link. El link nunca vuelve desde el servidor: vive solo aquí.
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<CalendarKind | "">("");
  const optionsRef = useRef<HTMLDetailsElement>(null);
  const [pasteFailed, setPasteFailed] = useState(false);
  /** Al cambiar el link, el error y el aviso de la respuesta anterior dejan de aplicar. */
  const [editedAt, setEditedAt] = useState<number | undefined>(undefined);
  /** Escribiendo a mano no se corrige letra por letra: se revisa al pegar o al salir del campo. */
  const [reviewed, setReviewed] = useState(false);
  const kindRef = useRef<HTMLSelectElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const showPaste = useSyncExternalStore(never, canReadClipboard, () => false);

  useEffect(() => {
    if (!state.at) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- patrón anterior a Next 16 (ADR 0033)
    setPasteFailed(false);
    if (state.ok) {
      setLabel("");
      setUrl("");
      setKind("");
      if (optionsRef.current) optionsRef.current.open = false;
      return;
    }
    // Lleva el foco al primer campo con error.
    if (state.errors?.url) urlRef.current?.focus();
    else if (state.errors?.label || state.errors?.kind) {
      // Un campo dentro de <details> cerrado no recibe el foco.
      if (optionsRef.current) optionsRef.current.open = true;
      (state.errors.label ? labelRef : kindRef).current?.focus();
    }
  }, [state]);

  const stale = state.at !== undefined && editedAt === state.at;
  const check = url.trim() ? normalizeIcsUrl(url) : null;
  const err = state.errors ?? {};
  const urlError = reviewed && check && !check.ok ? check.reason : stale ? undefined : err.url;
  const field = "mt-1 h-11 w-full rounded-xl border-[1.5px] bg-white px-3 text-base";

  const changeUrl = (value: string, pasted: boolean) => {
    setReviewed(pasted);
    setUrl(value);
    setPasteFailed(false);
    setEditedAt(state.at);
  };
  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) return changeUrl(text, true);
    } catch {
      // Permiso negado: queda pegar a mano.
    }
    setPasteFailed(true);
    urlRef.current?.focus();
  };

  return (
    <>
      <HowTo />
      <form action={action} onSubmit={submitKeeping(action, pending)} className="mt-5 flex flex-col gap-4" noValidate>
        <div>
          <label htmlFor="cal-url" className="text-[15px] font-semibold">
            Pega el link de tu calendario
          </label>
          <div className="flex gap-2">
            <input
              ref={urlRef}
              id="cal-url"
              name="url"
              type="url"
              inputMode="url"
              value={url}
              onChange={(e) => changeUrl(e.target.value, (e.nativeEvent as InputEvent).inputType === "insertFromPaste")}
              onBlur={() => setReviewed(true)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="webcal://… o https://…"
              aria-invalid={Boolean(urlError)}
              aria-describedby="cal-url-status cal-url-help"
              className={`${field} min-w-0 flex-1 ${urlError ? "border-buoy" : "border-line"}`}
            />
            {showPaste && (
              <button type="button" onClick={paste} disabled={disabled} className="mt-1 h-11 shrink-0 rounded-xl bg-white px-4 text-sm font-semibold ring-[1.5px] ring-line">
                Pegar
              </button>
            )}
          </div>
          <p id="cal-url-status" aria-live="polite" className="mt-1 text-[13px]">
            {pasteFailed
              ? "No pudimos leer lo que copiaste. Mantén presionado el campo y elige Pegar."
              : (urlError ?? (check?.ok ? `Link de ${check.provider} reconocido.` : ""))}
          </p>
          <p id="cal-url-help" className="mt-1 text-[13px] text-muted">
            Este link funciona como una llave: no se lo mandes a nadie más. Nosotros lo guardamos cifrado.
          </p>
        </div>

        <details ref={optionsRef}>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold underline-offset-4 hover:underline">
            Elegir nombre y tipo (opcional)
          </summary>
          <div className="mt-1 flex flex-col gap-4">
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
                placeholder="El que ya tiene"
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
                ref={kindRef}
                id="cal-kind"
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as CalendarKind | "")}
                aria-invalid={Boolean(err.kind)}
                aria-describedby={err.kind ? "cal-kind-err cal-kind-help" : "cal-kind-help"}
                className={`${field} ${err.kind ? "border-buoy" : "border-line"}`}
              >
                <option value="">Según su nombre</option>
                <KindOptions />
              </select>
              <p id="cal-kind-help" className="mt-1 text-[13px] text-muted">
                {kind ? kindHelp(kind) : "Si se llama, por ejemplo, “Exámenes”, lo tratamos así. Si no, queda Mixto. Puedes cambiarlo después."}
              </p>
              {err.kind && <p id="cal-kind-err" className="mt-1 text-[13px]">{err.kind}</p>}
            </div>
          </div>
        </details>

        {state.formError && <p role="alert" className="text-[15px]">{state.formError}</p>}
        <p className="text-[15px]" aria-live="polite">
          {pending ? "Probando el link y actualizando tu plan…" : state.ok && !stale ? connectedText(state) : ""}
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
    </>
  );
}

function connectedText({ added, applied }: AddCalendarState): string {
  const what = added ? `Conectamos “${added.label}” como ${KIND_INFO[added.kind].label}.` : "Calendario conectado.";
  const plan = applied ? "Tu plan ya lo considera." : "Lo leeremos en unos minutos y tu plan se ajustará.";
  return `${what} ${plan} Si el tipo no calza, cámbialo arriba, en Conectados.`;
}
