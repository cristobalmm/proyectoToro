"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { CoachError, CoachResponse } from "@/app/api/coach/route";
import { completeSession } from "@/app/actions/checkin";
import { saveDayAdjustment } from "@/app/actions/day-adjust";
import { editPlan, logEditedSession } from "@/app/actions/plan-edit";
import { busyText } from "@/lib/coach/failure";
import { COACH } from "@/lib/coach/messages";
import { FORM_FIELDS, isCard, restoreCard, toModelTurn, type Card, type Turn } from "@/lib/coach/cards";
import type { CoachProposal } from "@/lib/coach/proposals";
import { STALE as PLAN_STALE } from "@/lib/plan/plan-messages";
import { LOG_STALE, LOG_STALE_CHAT } from "@/lib/plan/log-messages";

/**
 * Aplica la propuesta con la misma acción que usan las hojas de Inicio, que vuelve a validar todo:
 * la del día (`saveDayAdjustment`), la de Registrar (`completeSession`, o `logEditedSession` si no estaba en el plan)
 * o la de Editar (`editPlan`). Devuelve el error, null si quedó aplicada, o `note` si quedó aplicada pero falta algo.
 */
async function applyProposal(p: CoachProposal): Promise<string | null | { note: string }> {
  if (p.kind === "plan_change") {
    // Sin reglas aceptadas: si ahora hay advertencias, no se guarda (se aceptan en Editar, sesión por sesión).
    const r = await editPlan(p.req, p.planId, []);
    if (r.status === "saved") return null;
    if (r.status === "needs_confirmation") {
      return `Ahora ese cambio tiene una advertencia: ${r.warnings.map((w) => w.message).join(" ")} No se aplicó. Si igual lo quieres, hazlo en Inicio → la sesión → Editar.`;
    }
    return r.message === PLAN_STALE ? PLAN_STALE_CHAT : r.message;
  }
  const fd = new FormData();
  // Solo los campos conocidos (lo guardado en la pestaña puede venir alterado).
  if (p.kind === "log_session" || p.kind === "log_extra") for (const k of FORM_FIELDS) fd.set(k, p.form[k]);
  if (p.kind === "log_extra") {
    const r = await logEditedSession(fd, p.req, p.planId);
    if (r.ok) return null;
    // Quedó hecha en el plan, sin el detalle: no se ofrece "Aplicar" otra vez.
    if (r.partial) return { note: r.partial };
    // También pasa si se guardó y se perdió la respuesta: no se afirma que no quedó.
    if (r.formError === PLAN_STALE) return "Tu plan cambió desde que el coach lo propuso. Revisa en Inicio si ya quedó registrada; si no, pídeselo de nuevo.";
    return r.formError ?? (Object.values(r.errors ?? {}).join(" ") || "No se pudo registrar. Inténtalo de nuevo.");
  }
  if (p.kind === "log_session") {
    fd.set("sessionId", p.sessionId);
    fd.set("sport", p.sportId);
    const r = await completeSession({}, fd);
    if (r.ok) return null;
    // El texto de la hoja dice "Cierra…": aquí no hay nada que cerrar.
    if (r.formError === LOG_STALE) return LOG_STALE_CHAT;
    return r.formError ?? (Object.values(r.errors ?? {}).join(" ") || "No se pudo registrar. Inténtalo de nuevo.");
  }
  fd.set("date", p.date);
  fd.set("choice", p.choice);
  for (const f of p.facilities) fd.append("facility", f);
  if (p.includePrevDay) fd.set("prevDay", "on");
  const r = await saveDayAdjustment({}, fd);
  return r.ok ? null : (r.error ?? "No se pudo aplicar. Inténtalo de nuevo.");
}

const PLAN_STALE_CHAT = "Tu plan cambió desde que el coach lo propuso: no se aplicó. Pídeselo de nuevo.";
const STORE = "coach-chat";
const SUGGESTIONS = ["¿Cómo voy esta semana?", "¿Por qué tengo esta sesión hoy?", "¿Qué logro tengo más cerca?", "Mañana estoy fuera de casa"];

const ERRORS: Record<CoachError, string> = {
  invalid: "No pude enviar ese mensaje. Revisa que no esté vacío ni sea muy largo.",
  unauthorized: "Tu sesión expiró. Vuelve a entrar para seguir conversando.",
  not_configured: "El coach todavía no está configurado en este servidor. El resto de la app funciona igual.",
  too_long: "La respuesta salió demasiado larga y no la muestro a medias. Prueba con una pregunta más acotada.",
  busy: busyText(),
  too_big: "La conversación quedó muy larga para el coach gratuito: reintentarla no va a funcionar. Toca «Nueva conversación» para empezar otra.",
  daily_limit: `Llegaste al máximo de ${COACH.DAILY_LIMIT} mensajes de las últimas 24 horas. El cupo se renueva solo.`,
  no_data: "No pude leer tu semana. Inténtalo de nuevo en un rato.",
  unavailable: "El coach no está disponible por ahora (se acabó el cupo gratuito o falló el servicio). El resto de la app funciona igual.",
};

/**
 * Chat del coach (ADR 0023). La conversación vive solo en esta pestaña (sessionStorage): no se guarda en la base.
 */
export function CoachChat({ name }: { name: string | null }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  // Guarda contra el doble toque en "Aplicar" (por tarjeta).
  const applying = useRef(new Set<string>());
  // Al empezar otra, la anterior se puede recuperar hasta que envíes un mensaje (no se guarda en ninguna parte).
  const [previous, setPrevious] = useState<Turn[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // Guarda contra el doble toque (el estado `busy` llega tarde al closure).
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const greeting = useRef<HTMLParagraphElement>(null);
  const startOverButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
      if (Array.isArray(saved)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- la conversación vive en el navegador
        setTurns(
          saved
            .filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
            .map((t) => ({
              role: t.role,
              content: t.content,
              ...(Array.isArray(t.cards) ? { cards: t.cards.filter(isCard).map(restoreCard) } : {}),
            })),
        );
      }
    } catch {
      // Sin almacenamiento: la conversación vive mientras la página esté abierta.
    }
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-30)));
    } catch {}
  }, [turns]);
  // Solo al llegar un mensaje nuevo: aplicar o descartar una tarjeta no debe mover la vista.
  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ block: "end" });
  }, [turns.length]);

  const send = async (message: string) => {
    const content = message.trim();
    if (!content || sending.current) return;
    sending.current = true;
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next);
    setPrevious(null);
    setText("");
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Solo los turnos recientes (el servidor también recorta).
        body: JSON.stringify({ messages: next.slice(-COACH.MAX_TURNS).map(toModelTurn) }),
      });
      const body = (await res.json().catch(() => null)) as CoachResponse | null;
      if (body && "reply" in body) {
        const cards = (body.proposals ?? []).map((p): Card => ({ p, state: "open" }));
        // Forma funcional: mientras el coach pensaba pudiste aplicar o descartar una tarjeta anterior.
        setTurns((all) => [...all, { role: "assistant", content: body.reply, ...(cards.length ? { cards } : {}) }]);
      }
      else if (body && "error" in body && body.error === "busy") setError(busyText(body.retryAfterS));
      else setError((body && "error" in body && ERRORS[body.error]) || ERRORS.unavailable);
    } catch {
      setError("No hay conexión. Tu mensaje quedó arriba; vuelve a intentarlo.");
    } finally {
      sending.current = false;
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const setCard = (ti: number, ci: number, patch: Partial<Card>) =>
    setTurns((all) => all.map((t, i) => (i !== ti ? t : { ...t, cards: t.cards?.map((c, j) => (j === ci ? { ...c, ...patch } : c)) })));

  const apply = async (ti: number, ci: number, p: CoachProposal) => {
    const key = `${ti}:${ci}`;
    if (applying.current.has(key)) return;
    applying.current.add(key);
    setCard(ti, ci, { state: "applying", error: undefined });
    try {
      const r = await applyProposal(p);
      setCard(ti, ci, typeof r === "string" ? { state: "open", error: r } : { state: "applied", note: r?.note });
    } catch {
      setCard(ti, ci, { state: "open", error: "No se pudo aplicar. Revisa tu conexión e inténtalo de nuevo." });
    } finally {
      applying.current.delete(key);
    }
  };

  const startOver = () => {
    setPrevious(turns);
    setTurns([]);
    setError(null);
    // Al saludo y no al cuadro de texto: así no se abre el teclado sin pedirlo.
    requestAnimationFrame(() => greeting.current?.focus());
  };
  const goBack = () => {
    if (previous) setTurns(previous);
    setPrevious(null);
    requestAnimationFrame(() => startOverButton.current?.focus());
  };
  const waiting = busy || turns.some((t) => t.cards?.some((c) => c.state === "applying"));

  return (
    <div className="flex flex-1 flex-col">
      <div role="log" aria-live="polite" aria-label="Conversación con el coach" className="flex flex-1 flex-col gap-2.5">
        {turns.length === 0 && (
          <div className="rounded-[18px] border-[1.5px] border-line bg-white px-4 py-3.5">
            <p ref={greeting} tabIndex={-1} className="font-semibold outline-none">Hola{name ? `, ${name}` : ""}. Pregúntame por tu semana, tu progreso o por qué te toca cada sesión. Si un día estás fuera o no puedes
              entrenar, cuéntamelo y te propongo el ajuste.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="min-h-11 rounded-full border-[1.5px] border-line px-3.5 text-left text-sm font-semibold"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`flex max-w-[85%] flex-col gap-2 ${t.role === "user" ? "self-end" : "self-start"}`}>
            <p
              className={`whitespace-pre-wrap break-words rounded-[18px] px-4 py-2.5 text-[15px] leading-[1.45] ${
                t.role === "user" ? "bg-card text-card-text" : "border-[1.5px] border-line bg-white"
              }`}
            >
              <span className="sr-only">{t.role === "user" ? "Tú: " : "Coach: "}</span>
              {t.content}
            </p>
            {t.cards?.map((c, j) => (
              <ProposalCard key={j} card={c} onApply={() => apply(i, j, c.p)} onDiscard={() => setCard(i, j, { state: "discarded", error: undefined })} />
            ))}
          </div>
        ))}
        {busy && (
          <p className="self-start rounded-[18px] border-[1.5px] border-line bg-white px-4 py-2.5 text-[15px] text-muted">Pensando…</p>
        )}
        <div ref={endRef} />
      </div>
      {turns.length > 0 ? (
        <button
          ref={startOverButton}
          type="button"
          onClick={startOver}
          disabled={waiting}
          className="mt-2 h-11 self-center px-3 text-sm font-semibold underline underline-offset-4 disabled:opacity-60"
        >
          Nueva conversación
        </button>
      ) : previous ? (
        <button type="button" onClick={goBack} className="mt-2 h-11 self-center px-3 text-sm font-semibold underline underline-offset-4">
          Volver a la conversación anterior
        </button>
      ) : null}
      {/* Fuera del log: si no, se anunciaría dos veces. */}
      {error && (
        <p role="alert" className="mt-2.5 rounded-[14px] border-[1.5px] border-line bg-white px-3 py-2.5 text-sm">
          {error}
        </p>
      )}

      <form
        className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] mt-3 flex items-end gap-2 bg-page pb-3 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <label htmlFor="coach-input" className="sr-only">
          Mensaje para el coach
        </label>
        <textarea
          ref={inputRef}
          id="coach-input"
          rows={1}
          maxLength={COACH.MAX_CHARS}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter envía; Shift+Enter (o mientras se compone con teclado de acentos/IME) no.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(text);
            }
          }}
          placeholder="Escribe tu pregunta…"
          className="max-h-32 min-h-12 flex-1 resize-none rounded-[18px] border-[1.5px] border-line bg-white px-4 py-3 text-base"
        />
        <button
          type="submit"
          disabled={busy || text.trim() === ""}
          className="min-h-12 rounded-full bg-btn px-5 text-sm font-semibold text-btn-text disabled:opacity-60"
        >
          Enviar
        </button>
      </form>
      <p className="pb-2 text-center text-xs text-muted">
        Responde un modelo de IA (Groq), que puede equivocarse. Se le envían tu nombre, tu plan y tus registros; no tu peso
        ni los títulos de tu calendario. La app no guarda la conversación.
      </p>
    </div>
  );
}

function ProposalCard({ card, onApply, onDiscard }: { card: Card; onApply: () => void; onDiscard: () => void }) {
  const { p, state, error, note } = card;
  const isLog = p.kind === "log_session" || p.kind === "log_extra";
  const busy = state === "applying";
  const id = useId();
  const result = useRef<HTMLParagraphElement>(null);
  const prev = useRef(state);
  // Al aplicar o descartar desaparecen los botones: el foco pasa al resultado (no al inicio de la página).
  useEffect(() => {
    if (prev.current !== state && (state === "applied" || state === "discarded")) result.current?.focus();
    prev.current = state;
  }, [state]);
  return (
    <section aria-labelledby={`${id}-t`} className="break-words rounded-[18px] border-[1.5px] border-ink bg-white px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        Propuesta · {isLog ? "registrar sesión" : p.kind === "plan_change" ? "cambio al plan" : "ajuste del día"}
      </p>
      <p id={`${id}-t`} className="mt-1 font-semibold leading-snug">
        {p.title}
      </p>
      <p className="mt-1 text-sm text-muted">{p.detail}</p>
      {state === "applied" ? (
        <p ref={result} tabIndex={-1} className="mt-2.5 text-sm font-semibold rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          {note ? `${note} ` : isLog ? "Registrada:" : p.kind === "plan_change" ? "Aplicado:" : "Aplicado. Tu plan se actualiza con este ajuste:"}{" "}
          <Link href="/" className="underline underline-offset-2">
            {isLog ? "mírala en Inicio" : p.kind === "plan_change" ? "mira tu plan en Inicio" : "míralo en Inicio"}
          </Link>
          .
        </p>
      ) : state === "discarded" ? (
        <p ref={result} tabIndex={-1} className="mt-2.5 text-sm text-muted rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          Descartada: no se cambió nada.
        </p>
      ) : (
        <>
          {error && <p className="mt-2.5 text-sm font-semibold">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onApply}
              disabled={busy}
              aria-describedby={`${id}-t`}
              className="min-h-11 flex-1 rounded-full bg-btn px-4 text-sm font-semibold text-btn-text disabled:opacity-60"
            >
              {busy ? "Aplicando…" : "Aplicar"}
            </button>
            <button
              type="button"
              onClick={onDiscard}
              disabled={busy}
              aria-describedby={`${id}-t`}
              className="min-h-11 rounded-full border-[1.5px] border-line px-4 text-sm font-semibold disabled:opacity-60"
            >
              Descartar
            </button>
          </div>
        </>
      )}
    </section>
  );
}
