"use client";

import { useEffect, useRef, useState } from "react";
import type { CoachError, CoachResponse } from "@/app/api/coach/route";
import { COACH, type CoachTurn } from "@/lib/coach/messages";

const STORE = "coach-chat";
const SUGGESTIONS = ["¿Cómo voy esta semana?", "¿Por qué tengo esta sesión hoy?", "¿Qué logro tengo más cerca?"];

const ERRORS: Record<CoachError, string> = {
  invalid: "No pude enviar ese mensaje. Revisa que no esté vacío ni sea muy largo.",
  unauthorized: "Tu sesión expiró. Vuelve a entrar para seguir conversando.",
  not_configured: "El coach todavía no está configurado en este servidor. El resto de la app funciona igual.",
  too_long: "La respuesta salió demasiado larga y no la muestro a medias. Prueba con una pregunta más acotada.",
  daily_limit: `Llegaste al máximo de ${COACH.DAILY_LIMIT} mensajes de las últimas 24 horas. El cupo se renueva solo.`,
  no_data: "No pude leer tu semana. Inténtalo de nuevo en un rato.",
  unavailable: "El coach no está disponible por ahora (se acabó el cupo gratuito o falló el servicio). El resto de la app funciona igual.",
};

/**
 * Chat del coach (ADR 0023). La conversación vive solo en esta pestaña (sessionStorage): no se guarda en la base.
 */
export function CoachChat({ name }: { name: string | null }) {
  const [turns, setTurns] = useState<CoachTurn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // Guarda contra el doble toque (el estado `busy` llega tarde al closure).
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
      if (Array.isArray(saved)) setTurns(saved.filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string"));
    } catch {
      // Sin almacenamiento: la conversación vive mientras la página esté abierta.
    }
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-30)));
    } catch {}
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  const send = async (message: string) => {
    const content = message.trim();
    if (!content || sending.current) return;
    sending.current = true;
    const next: CoachTurn[] = [...turns, { role: "user", content }];
    setTurns(next);
    setText("");
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Solo los turnos recientes (el servidor también recorta).
        body: JSON.stringify({ messages: next.slice(-COACH.MAX_TURNS) }),
      });
      const body = (await res.json().catch(() => null)) as CoachResponse | null;
      if (body && "reply" in body) setTurns([...next, { role: "assistant", content: body.reply }]);
      else setError((body && "error" in body && ERRORS[body.error]) || ERRORS.unavailable);
    } catch {
      setError("No hay conexión. Tu mensaje quedó arriba; vuelve a intentarlo.");
    } finally {
      sending.current = false;
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <div role="log" aria-live="polite" aria-label="Conversación con el coach" className="flex flex-1 flex-col gap-2.5">
        {turns.length === 0 && (
          <div className="rounded-[18px] border-[1.5px] border-line bg-white px-4 py-3.5">
            <p className="font-semibold">Hola{name ? `, ${name}` : ""}. Pregúntame por tu semana, tu progreso o por qué te toca cada sesión.</p>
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
          <p
            key={i}
            className={`max-w-[85%] whitespace-pre-wrap break-words rounded-[18px] px-4 py-2.5 text-[15px] leading-[1.45] ${
              t.role === "user" ? "self-end bg-card text-card-text" : "self-start border-[1.5px] border-line bg-white"
            }`}
          >
            <span className="sr-only">{t.role === "user" ? "Tú: " : "Coach: "}</span>
            {t.content}
          </p>
        ))}
        {busy && (
          <p className="self-start rounded-[18px] border-[1.5px] border-line bg-white px-4 py-2.5 text-[15px] text-muted">Pensando…</p>
        )}
        <div ref={endRef} />
      </div>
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
          className="max-h-32 min-h-12 flex-1 resize-none rounded-[18px] border-[1.5px] border-line bg-white px-4 py-3 text-[15px]"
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
