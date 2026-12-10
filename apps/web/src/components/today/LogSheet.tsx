"use client";

import type { Intensity } from "@coach/core";
import { useActionState, useEffect, useRef, useState } from "react";
import { completeSession, type CompleteState } from "@/app/actions/checkin";
import { distanceField, formatPace, LEVELS, parseLogInput, swimPreview } from "@/lib/plan/log-input";
import { runSpeed } from "@coach/core";
import type { LoggedDetails, SessionView } from "@/lib/plan/today-model";
import { saveFailure } from "@/lib/save-failure";

type Props = {
  session: SessionView;
  sportName: string;
  /** Cerros que ya usaste (trekking), para escribirlos igual. */
  routeSuggestions?: string[];
  preview: boolean;
  /** Vista previa: se guarda solo en la pantalla. */
  onPreviewSave: (logged: LoggedDetails) => void;
  onClose: () => void;
  /** Se registró con éxito (en vez de onClose): el padre muestra la tarjeta de la sesión. */
  onSaved?: () => void;
};

/**
 * Hoja "Registrar sesión" (ADR 0016): tiempo real y, en natación, distancia (opcional) con el ritmo al tiro;
 * en los demás deportes, intensidad del 1 al 3. <dialog> nativo, como la hoja de ajustes del día.
 */
export function LogSheet({ session, sportName, routeSuggestions = [], preview, onPreviewSave, onClose, onSaved }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Si se cae la red, la acción del servidor lanza: se convierte en un mensaje en la hoja (no se pierde lo escrito).
  const [state, action, pending] = useActionState<CompleteState, FormData>(async (prev, fd) => {
    try {
      return await completeSession(prev, fd);
    } catch (e) {
      // Lo que escribiste sigue en la hoja; una redirección (sesión vencida) se deja pasar.
      return { formError: saveFailure(e).message, at: Date.now() };
    }
  }, {});
  const [previewErrors, setPreviewErrors] = useState<CompleteState["errors"]>(undefined);
  // Fútbol con plan B (ADR 0021): eliges qué hiciste; los campos y la validación siguen a ese deporte.
  const options = session.alt
    ? [
        { sportId: session.sportId, name: sportName, durationMin: session.durationMin },
        { sportId: session.alt.sportId, name: session.alt.sportName, durationMin: session.alt.durationMin },
      ]
    : null;
  // Si el registro trae un deporte que no es ninguna opción (datos viejos), se parte del de la sesión.
  const loggedSport = session.logged?.sportId ?? session.sportId;
  const [doneSport, setDoneSport] = useState(options && !options.some((o) => o.sportId === loggedSport) ? session.sportId : loggedSport);
  const swim = doneSport === "swimming";
  const [duration, setDuration] = useState(String(session.logged?.durationMin ?? session.durationMin));
  // Natación en metros; trote y trekking en km (ADR 0019).
  const dField = distanceField(doneSport);
  const inKm = dField?.unit === "km";
  const hiking = doneSport === "hiking";
  const [distance, setDistance] = useState(
    session.logged?.distanceM ? (inKm ? String(session.logged.distanceM / 1000).replace(".", ",") : String(session.logged.distanceM)) : "",
  );
  const [elevation, setElevation] = useState(session.logged?.elevationM != null ? String(session.logged.elevationM) : "");
  const elevRef = useRef<HTMLInputElement>(null);
  const [route, setRoute] = useState(session.logged?.routeName ?? "");
  const routeRef = useRef<HTMLInputElement>(null);
  const [intensity, setIntensity] = useState<Intensity | null>(session.logged?.intensity ?? (swim ? null : session.intensity));
  const durRef = useRef<HTMLInputElement>(null);
  const distRef = useRef<HTMLInputElement>(null);
  const intensityRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const err = previewErrors ?? state.errors ?? {};
  // Guardado: se muestra la tarjeta de la sesión (fase 3a-6) si el padre la ofrece; si no, se cierra.
  useEffect(() => {
    if (state.ok) (onSaved ?? onClose)();
  }, [state, onClose, onSaved]);
  // Lleva el foco al primer campo con error.
  useEffect(() => {
    if (err.route) routeRef.current?.focus();
    else if (err.duration) durRef.current?.focus();
    else if (err.distance) distRef.current?.focus();
    else if (err.elevation) elevRef.current?.focus();
    else if (err.intensity) intensityRef.current?.focus();
  }, [err.route, err.duration, err.distance, err.elevation, err.intensity]);

  const close = () => !pending && onClose();
  const distNum = Number(distance);
  const live = swim && distance.trim() !== "" && Number.isFinite(distNum) ? swimPreview(Number(duration), distNum) : null;
  // Trote: ritmo por km mientras se escribe (calculado en el motor).
  const runKm = Number(distance.replace(",", "."));
  const runLive =
    doneSport === "running" && distance.trim() !== "" && Number.isFinite(runKm) ? runSpeed(runKm * 1000, Number(duration)) : null;
  const needsIntensity = !swim || distance.trim() === "";
  const field = "mt-1 h-12 w-full rounded-xl border-[1.5px] bg-white px-3 text-lg";

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // Si el navegador cierra el diálogo por su cuenta mientras se guarda, se reabre para mostrar el resultado.
      onClose={() => (pending ? ref.current?.showModal() : onClose())}
      onClick={(e) => e.target === ref.current && close()}
      aria-labelledby="log-sheet-title"
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <form
        action={(fd) => {
          if (preview) {
            // Vista previa: misma validación, pero se guarda solo en la pantalla.
            const r = parseLogInput({ sportId: doneSport, duration, distance, elevation, route, intensity });
            if (!r.ok) return setPreviewErrors(r.errors);
            onPreviewSave({
              sportId: doneSport,
              durationMin: r.value.durationMin,
              distanceM: r.value.distanceM,
              elevationM: r.value.elevationM,
              routeName: r.value.routeName,
              intensity: r.value.intensity,
            });
            onClose();
            return;
          }
          setPreviewErrors(undefined);
          action(fd);
        }}
        aria-busy={pending}
        className="mx-auto max-w-[430px] rounded-t-[28px] bg-page px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 text-ink"
        noValidate
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
        <h2 id="log-sheet-title" className="font-display text-[30px] font-extrabold leading-none">
          Registrar {options ? `${sportName.toLowerCase()} o plan B` : sportName.toLowerCase()}
        </h2>
        <input type="hidden" name="sessionId" value={session.id} />
        {options && <input type="hidden" name="sport" value={doneSport} />}

        <fieldset disabled={pending} className="mt-5 flex flex-col gap-4">
          {options && (
            <fieldset>
              <legend className="text-[13px] font-semibold">¿Qué hiciste?</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {options.map((o) => (
                  <label
                    key={o.sportId}
                    className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] bg-white px-3 text-[15px] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
                      doneSport === o.sportId ? "border-ink font-semibold" : "border-line"
                    }`}
                  >
                    <input
                      type="radio"
                      name="done-sport"
                      value={o.sportId}
                      checked={doneSport === o.sportId}
                      onChange={() => {
                        // Al cambiar de deporte, los datos del otro ya no sirven: se parte de lo planificado.
                        setDoneSport(o.sportId);
                        setDuration(String(o.durationMin));
                        setDistance("");
                        setElevation("");
                        setRoute("");
                      }}
                      className="size-4 accent-[var(--ink)]"
                    />
                    {o.name}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-[13px] text-muted">Cualquiera de los dos cuenta para tu semana.</p>
            </fieldset>
          )}
          {hiking && (
            <div>
              <label htmlFor="log-route" className="text-[13px] font-semibold">
                Cerro o ruta <span className="font-normal text-muted">opcional</span>
              </label>
              <input
                ref={routeRef}
                id="log-route"
                name="route"
                list={routeSuggestions.length > 0 ? "log-route-list" : undefined}
                enterKeyHint="next"
                autoComplete="off"
                autoCapitalize="words"
                // Sin maxLength: cuenta unidades UTF-16 (un emoji vale 2); el límite de 60 caracteres lo dice el error.
                placeholder="Ej. Cerro Manquehue"
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                aria-invalid={Boolean(err.route)}
                aria-describedby={err.route ? "log-route-err" : "log-route-help"}
                className={`${field} ${err.route ? "border-buoy" : "border-line"}`}
              />
              {routeSuggestions.length > 0 && (
                <datalist id="log-route-list">
                  {routeSuggestions.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              )}
              {err.route ? (
                <p id="log-route-err" className="mt-1 text-[13px]">{err.route}</p>
              ) : (
                <p id="log-route-help" className="mt-1 text-[13px] text-muted">
                  Si vuelves al mismo cerro, comparamos tu tiempo con tus salidas anteriores parecidas.
                </p>
              )}
            </div>
          )}
          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="log-duration" className="text-[13px] font-semibold">
                Tiempo (min)
              </label>
              <input
                ref={durRef}
                id="log-duration"
                name="duration"
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                value={duration}
                onChange={(e) => setDuration(e.target.value.replace(/\D/g, "").slice(0, 3))}
                aria-invalid={Boolean(err.duration)}
                aria-describedby={err.duration ? "log-duration-err" : undefined}
                className={`${field} ${err.duration ? "border-buoy" : "border-line"}`}
              />
            </div>
            {dField && (
              <div className="flex-1">
                <label htmlFor="log-distance" className="text-[13px] font-semibold">
                  {inKm ? "Distancia (km)" : "Distancia (m)"}{" "}
                  <span className="font-normal text-muted">{dField.recommended ? "recomendado" : "opcional"}</span>
                </label>
                <input
                  ref={distRef}
                  id="log-distance"
                  name="distance"
                  inputMode={inKm ? "decimal" : "numeric"}
                  enterKeyHint="done"
                  autoComplete="off"
                  placeholder={inKm ? "Ej. 5,2" : "Ej. 1500"}
                  value={distance}
                  onChange={(e) =>
                    setDistance(inKm ? e.target.value.replace(/[^\d.,]/g, "").slice(0, 6) : e.target.value.replace(/\D/g, "").slice(0, 5))
                  }
                  aria-invalid={Boolean(err.distance)}
                  aria-describedby={err.distance ? "log-distance-err" : "log-pace"}
                  className={`${field} ${err.distance ? "border-buoy" : "border-line"}`}
                />
              </div>
            )}
          </div>
          {hiking && (
            <div>
              <label htmlFor="log-elevation" className="text-[13px] font-semibold">
                Desnivel de subida (m) <span className="font-normal text-muted">recomendado</span>
              </label>
              <input
                ref={elevRef}
                id="log-elevation"
                name="elevation"
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                placeholder="Ej. 600"
                value={elevation}
                onChange={(e) => setElevation(e.target.value.replace(/\D/g, "").slice(0, 4))}
                aria-invalid={Boolean(err.elevation)}
                aria-describedby={err.elevation ? "log-elevation-err" : "log-pace"}
                className={`${field} ${err.elevation ? "border-buoy" : "border-line"}`}
              />
            </div>
          )}
          {err.elevation && <p id="log-elevation-err" className="-mt-2 text-[13px]">{err.elevation}</p>}
          {err.duration && <p id="log-duration-err" className="-mt-2 text-[13px]">{err.duration}</p>}
          {err.distance && <p id="log-distance-err" className="-mt-2 text-[13px]">{err.distance}</p>}
          {inKm && (
            <p id="log-pace" className="-mt-2 min-h-5 text-sm" aria-live="polite">
              {runLive ? (
                <>
                  Ritmo <strong className="font-semibold">{formatPace(runLive.secPerKm)}/km</strong>.
                </>
              ) : (
                <span className="text-muted">
                  {hiking
                    ? "Con la distancia y el desnivel calculamos la pendiente y la usamos para estimar tu esfuerzo y tu energía."
                    : "Con la distancia calculamos tu ritmo y usamos tu velocidad para estimar tu esfuerzo y tu energía."}
                </span>
              )}
            </p>
          )}
          {swim && (
            <p id="log-pace" className="-mt-2 min-h-5 text-sm" aria-live="polite">
              {live ? (
                <>
                  Ritmo <strong className="font-semibold">{live.pace}/100 m</strong>, {live.band}. Incluye las pausas.
                </>
              ) : (
                <span className="text-muted">Con la distancia calculamos tu ritmo y tu esfuerzo real.</span>
              )}
            </p>
          )}

          {needsIntensity && (
            <fieldset>
              <legend className="text-[13px] font-semibold">Intensidad</legend>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {LEVELS.map((l) => (
                  <label
                    key={l.value}
                    className={`flex cursor-pointer flex-col items-center rounded-[14px] border-[1.5px] px-2 py-2.5 text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
                      intensity === l.value ? "border-ink bg-white" : "border-line bg-white/60"
                    }`}
                  >
                    <input
                      ref={l.n === 1 ? intensityRef : undefined}
                      type="radio"
                      name="intensity"
                      value={l.value}
                      aria-describedby={err.intensity ? "log-intensity-err" : undefined}
                      checked={intensity === l.value}
                      onChange={() => setIntensity(l.value)}
                      className="sr-only"
                    />
                    <span className="font-display text-[26px] font-extrabold leading-none">{l.n}</span>
                    <span className="mt-1 text-[13px] font-semibold">{l.label}</span>
                    <span className="mt-0.5 text-[11px] leading-tight text-muted">{l.help[doneSport] ?? l.help.default}</span>
                  </label>
                ))}
              </div>
              {err.intensity && (
                <p id="log-intensity-err" role="alert" className="mt-1 text-[13px]">
                  {err.intensity}
                </p>
              )}
            </fieldset>
          )}
        </fieldset>

        <p className="mt-3 min-h-5 text-sm" aria-live="polite">
          {pending ? "Guardando…" : state.formError ? <span className="text-buoy">{state.formError}</span> : ""}
        </p>
        <div className="mt-1 flex gap-2.5">
          <button
            type="button"
            onClick={close}
            aria-disabled={pending}
            className="h-[52px] flex-1 rounded-2xl border-[1.5px] border-line font-semibold aria-disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="submit"
            aria-disabled={pending}
            onClick={(e) => pending && e.preventDefault()}
            className="h-[52px] flex-[2] rounded-2xl bg-btn font-semibold text-btn-text aria-disabled:opacity-60"
          >
            {pending ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
