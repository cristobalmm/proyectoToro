"use client";

import { useActionState, useEffect, useId, useRef, useState, type RefObject } from "react";
import { formatKg, longDateOf } from "@/lib/body/format";
import { addWeight, removeWeight, saveBodyProfile, type BodyFormState } from "./actions";

const input =
  "h-11 w-full rounded-xl border-[1.5px] border-line bg-white px-3 text-base aria-[invalid=true]:border-buoy";
const button =
  "h-11 shrink-0 whitespace-nowrap rounded-xl bg-btn px-5 text-sm font-semibold text-btn-text aria-disabled:opacity-60";

const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;

function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} className="mt-1 text-[13px] leading-[1.4] text-ink">
      {text}
    </p>
  );
}

/** Mensaje general. `key` lo vuelve a montar en cada respuesta, para que se anuncie aunque repita el texto. */
function Status({ state }: { state: BodyFormState }) {
  if (state.formError) {
    return (
      <p key={state.at} role="alert" className="text-[13px] leading-[1.4]">
        {state.formError}
      </p>
    );
  }
  return (
    <p key={state.at} role="status" className="text-[13px] leading-[1.4] text-muted">
      {state.notice ?? ""}
    </p>
  );
}

type Field = keyof NonNullable<BodyFormState["errors"]>;

/** Tras un envío con errores, lleva el foco al primer campo inválido (su error se lee con aria-describedby). */
function useFocusFirstError(state: BodyFormState, fields: [Field, RefObject<HTMLInputElement | null>][]) {
  useEffect(() => {
    if (!state.errors) return;
    fields.find(([f]) => state.errors?.[f])?.[1].current?.focus();
    // Solo cuando llega una respuesta nueva.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.at]);
}

export type BodyProfile = { targetDays: number; heightCm: number | null; reminder: boolean };

/** Meta de días, estatura y recordatorio. Campos controlados: React 19 no los vacía tras la acción. */
export function ProfileForm({ initial }: { initial: BodyProfile }) {
  const [state, action, pending] = useActionState<BodyFormState, FormData>(saveBodyProfile, {});
  const [target, setTarget] = useState(initial.targetDays);
  const [height, setHeight] = useState(initial.heightCm?.toString() ?? "");
  const [reminder, setReminder] = useState(initial.reminder);
  const id = useId();
  const firstRadio = useRef<HTMLInputElement>(null);
  const heightRef = useRef<HTMLInputElement>(null);
  useFocusFirstError(state, [
    ["targetDays", firstRadio],
    ["height", heightRef],
  ]);
  const targetErr = state.errors?.targetDays ? `${id}-target-err` : undefined;

  return (
    <form action={action} className="flex flex-col gap-6">
      <div>
        <p id={`${id}-target-label`} className="text-base font-semibold">
          Días activos por semana
        </p>
        <p id={`${id}-target-help`} className="mt-0.5 text-[13px] leading-[1.4] text-muted">
          Tu meta de constancia: cuántos días a la semana quieres moverte.
        </p>
        <div role="radiogroup" aria-labelledby={`${id}-target-label`} className="mt-2 grid grid-cols-7 gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <label
              key={n}
              className="flex h-11 cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-line bg-white text-base font-semibold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
            >
              <input
                ref={n === 1 ? firstRadio : undefined}
                type="radio"
                name="targetDays"
                value={n}
                checked={target === n}
                onChange={() => setTarget(n)}
                aria-describedby={describedBy(`${id}-target-help`, targetErr)}
                className="sr-only"
              />
              <span aria-hidden="true">{n}</span>
              <span className="sr-only">{n === 1 ? "1 día" : `${n} días`}</span>
            </label>
          ))}
        </div>
        <FieldError id={`${id}-target-err`} text={state.errors?.targetDays} />
      </div>

      <div>
        <label htmlFor={`${id}-height`} className="text-base font-semibold">
          Estatura (cm) <span className="font-normal text-muted">— opcional</span>
        </label>
        <input
          ref={heightRef}
          id={`${id}-height`}
          name="height"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Por ejemplo, 175"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
          aria-invalid={Boolean(state.errors?.height)}
          aria-describedby={state.errors?.height ? `${id}-height-err` : undefined}
          className={`${input} mt-1`}
        />
        <FieldError id={`${id}-height-err`} text={state.errors?.height} />
      </div>

      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name="reminder"
          checked={reminder}
          onChange={(e) => setReminder(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <span>
          <span className="block text-base font-semibold">Recordarme pesarme cada 4 semanas</span>
          <span className="block text-[13px] leading-[1.4] text-muted">Aparece una tarjeta en Hoy. Puedes posponerla.</span>
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className={button}>
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

/** Registrar un peso. La fecha parte en hoy; el servidor la vuelve a validar. */
export function WeightForm({ today, minDate }: { today: string; minDate: string }) {
  const [state, action, pending] = useActionState<BodyFormState, FormData>(addWeight, {});
  const [weight, setWeight] = useState("");
  const [date, setDate] = useState(today);
  const id = useId();
  const weightRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const lastAt = useRef<number | undefined>(undefined);
  useFocusFirstError(state, [
    ["weight", weightRef],
    ["date", dateRef],
  ]);

  // Tras guardar con éxito, el campo de peso queda vacío para el próximo registro.
  useEffect(() => {
    if (state.ok && state.at !== lastAt.current) {
      lastAt.current = state.at;
      setWeight("");
      setDate(today);
    }
  }, [state, today]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid grid-cols-[1fr_1.3fr] gap-3">
        <div>
          <label htmlFor={`${id}-weight`} className="text-[13px] font-semibold">
            Peso (kg)
          </label>
          <input
            ref={weightRef}
            id={`${id}-weight`}
            name="weight"
            inputMode="decimal"
            autoComplete="off"
            placeholder="72,5"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            aria-invalid={Boolean(state.errors?.weight)}
            aria-describedby={state.errors?.weight ? `${id}-weight-err` : undefined}
            className={`${input} mt-1`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-date`} className="text-[13px] font-semibold">
            Fecha
          </label>
          <input
            ref={dateRef}
            id={`${id}-date`}
            name="date"
            type="date"
            min={minDate}
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={Boolean(state.errors?.date)}
            aria-describedby={state.errors?.date ? `${id}-date-err` : undefined}
            className={`${input} mt-1`}
          />
        </div>
      </div>
      <FieldError id={`${id}-weight-err`} text={state.errors?.weight} />
      <FieldError id={`${id}-date-err`} text={state.errors?.date} />
      <div className="flex items-center gap-3">
        <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className={button}>
          {pending ? "Guardando…" : "Guardar peso"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

export type WeightRowData = { id: number; measuredOn: string; weightKg: number };

/**
 * Historial de pesos. El borrado vive aquí (no en cada fila): la fila desaparece al borrar,
 * así que el aviso y el foco quedan en el título, que sí sigue en pantalla.
 */
export function WeightHistory({ rows, disabled }: { rows: WeightRowData[]; disabled: boolean }) {
  const [state, action, pending] = useActionState<BodyFormState, FormData>(removeWeight, {});
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state.ok) titleRef.current?.focus();
  }, [state.at, state.ok]);

  return (
    <>
      <h3 ref={titleRef} tabIndex={-1} className="mt-6 text-base font-semibold outline-none">
        Historial
      </h3>
      <Status state={state} />
      {rows.length === 0 ? (
        <p className="mt-1 text-[15px] text-muted">Todavía no registras ningún peso.</p>
      ) : (
        <ul className="mt-1 rounded-[18px] bg-white px-4 ring-[1.5px] ring-line">
          {rows.map((w) => (
            <WeightRow key={w.id} row={w} disabled={disabled} action={action} pending={pending} />
          ))}
        </ul>
      )}
    </>
  );
}

/** Un peso, con borrado en dos toques para no perderlo por accidente. Escape cancela. */
function WeightRow({
  row,
  disabled,
  action,
  pending,
}: {
  row: WeightRowData;
  disabled: boolean;
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const label = longDateOf(row.measuredOn);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const cancel = () => {
    setConfirming(false);
    requestAnimationFrame(() => askRef.current?.focus());
  };

  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 border-b border-line py-2 last:border-b-0">
      <span>
        <span className="block text-base font-semibold">{formatKg(row.weightKg)}</span>
        <span className="block text-[13px] text-muted">{label}</span>
      </span>
      {confirming ? (
        <form action={action} onKeyDown={(e) => e.key === "Escape" && cancel()} className="flex items-center gap-2">
          <input type="hidden" name="id" value={row.id} />
          <button type="button" onClick={cancel} className="h-11 px-2 text-sm text-muted">
            Cancelar
          </button>
          <button
            ref={confirmRef}
            type="submit"
            aria-label={`Sí, borrar el peso del ${label}`}
            aria-disabled={pending}
            onClick={(e) => pending && e.preventDefault()}
            className="h-11 rounded-xl bg-buoy px-4 text-sm font-semibold text-white aria-disabled:opacity-60"
          >
            {pending ? "Borrando…" : "Sí, borrar"}
          </button>
        </form>
      ) : (
        <button
          ref={askRef}
          type="button"
          disabled={disabled}
          onClick={() => setConfirming(true)}
          aria-label={`Borrar el peso del ${label}`}
          className="h-11 px-2 text-sm font-semibold underline-offset-4 hover:underline disabled:opacity-50"
        >
          Borrar
        </button>
      )}
    </li>
  );
}
