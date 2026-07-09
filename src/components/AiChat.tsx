import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../state/store";
import { useAuth } from "../auth";
import { todayISO } from "../utils/dates";
import { applyAiOperations, summarizeStateForPrompt } from "../ai/applyOperations";
import { getModel, isAiAvailable, parseAiResult, type AiOperation } from "../ai/gemini";
import { IconX, IconTrash } from "./Icons";
import type { Content } from "firebase/ai";

interface ChatTurn {
  role: "user" | "model";
  text: string;
  appliedCount?: number;
  errors?: string[];
  /** When set, the model proposed high-impact ops awaiting user confirmation. */
  pendingOps?: AiOperation[];
  /** undefined = awaiting; true = approved & applied; false = rejected. */
  confirmed?: boolean;
}

const STORAGE_KEY = "easy-gantt-chat-open";

/** Operations the user must explicitly confirm before they get applied. */
function isHighImpact(ops: AiOperation[]): boolean {
  if (ops.length >= 4) return true;
  return ops.some(
    (o) =>
      o.type === "rearrange" ||
      o.type === "delete_task" ||
      o.type === "update_settings",
  );
}

function describeOps(ops: AiOperation[]): string {
  const counts: Record<string, number> = {};
  for (const o of ops) counts[o.type] = (counts[o.type] ?? 0) + 1;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(counts)) parts.push(`${v}× ${k}`);
  return parts.join(", ");
}

export function AiChat() {
  const { state, dispatch } = useStore();
  const { user } = useAuth();
  const [open, setOpen] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_KEY) === "1";
  });
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<{ aborted: boolean } | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, open ? "1" : "0");
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, busy]);

  const available = isAiAvailable();

  // History fed back to the model. We keep only the user/assistant text
  // (no reapplied state context — that goes in the next user turn instead).
  // Sanitize: drop empty turns, drop any leading 'model' turns (Gemini
  // requires history to start with 'user'), and collapse consecutive same-role
  // turns by keeping only the last one in each run (Gemini rejects
  // model→model or user→user sequences).
  const history: Content[] = useMemo(() => {
    const cleaned = turns
      .map((t) => ({
        role: (t.role === "model" ? "model" : "user") as "user" | "model",
        text: (t.text ?? "").trim(),
      }))
      .filter((t) => t.text.length > 0);
    while (cleaned.length && cleaned[0].role === "model") cleaned.shift();
    const out: Content[] = [];
    for (const t of cleaned) {
      if (out.length && out[out.length - 1].role === t.role) {
        out[out.length - 1] = { role: t.role, parts: [{ text: t.text }] };
      } else {
        out.push({ role: t.role, parts: [{ text: t.text }] });
      }
    }
    return out;
  }, [turns]);

  async function send() {
    const text = input.trim();
    if (!text || busy || !available) return;
    setInput("");
    setErr(null);
    const userTurn: ChatTurn = { role: "user", text };
    setTurns((prev) => [...prev, userTurn]);
    setBusy(true);
    const token = { aborted: false };
    abortRef.current = token;

    try {
      const model = getModel();
      const chat = model.startChat({ history });
      const stateSummary = summarizeStateForPrompt(state, todayISO(), user);
      const prompt = `Current Gantt state (JSON):\n${stateSummary}\n\nUser: ${text}`;
      const TIMEOUT_MS = 60_000;
      const result = await Promise.race([
        chat.sendMessage(prompt),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout after ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS),
        ),
      ]);
      if (token.aborted) return;
      const raw = result.response.text();
      const parsed = parseAiResult(raw);

      let appliedCount = 0;
      let errors: string[] = [];
      const needsConfirm = parsed.operations.length > 0 && isHighImpact(parsed.operations);
      if (parsed.operations.length > 0 && !needsConfirm) {
        const out = applyAiOperations(state, parsed.operations);
        appliedCount = out.appliedCount;
        errors = out.errors;
        if (appliedCount > 0) {
          dispatch({ type: "REPLACE_STATE", state: out.state });
        }
      }
      setTurns((prev) => [
        ...prev,
        {
          role: "model",
          text:
            parsed.reply ||
            (needsConfirm
              ? `Proposta: ${describeOps(parsed.operations)}. Confermi?`
              : appliedCount
              ? `Applied ${appliedCount} change(s).`
              : "Done."),
          appliedCount: needsConfirm ? undefined : appliedCount,
          errors: needsConfirm ? undefined : errors,
          pendingOps: needsConfirm ? parsed.operations : undefined,
        },
      ]);
    } catch (e) {
      if (token.aborted) return;
      const msg = e instanceof Error ? e.message : String(e);
      setErr(msg);
      setTurns((prev) => [
        ...prev,
        { role: "model", text: `⚠ ${msg}` },
      ]);
    } finally {
      if (abortRef.current === token) abortRef.current = null;
      setBusy(false);
    }
  }

  function stop() {
    if (abortRef.current) {
      abortRef.current.aborted = true;
      abortRef.current = null;
    }
    setBusy(false);
    setTurns((prev) => [
      ...prev,
      { role: "model", text: "⚠ Stopped" },
    ]);
  }

  function clearChat() {
    setTurns([]);
    setErr(null);
  }

  function confirmTurn(index: number) {
    setTurns((prev) => {
      const turn = prev[index];
      if (!turn || !turn.pendingOps || turn.confirmed !== undefined) return prev;
      const out = applyAiOperations(state, turn.pendingOps);
      if (out.appliedCount > 0) {
        dispatch({ type: "REPLACE_STATE", state: out.state });
      }
      const next = [...prev];
      next[index] = {
        ...turn,
        confirmed: true,
        appliedCount: out.appliedCount,
        errors: out.errors,
        pendingOps: undefined,
      };
      return next;
    });
  }

  function rejectTurn(index: number) {
    setTurns((prev) => {
      const turn = prev[index];
      if (!turn || !turn.pendingOps || turn.confirmed !== undefined) return prev;
      const next = [...prev];
      next[index] = { ...turn, confirmed: false, pendingOps: undefined };
      return next;
    });
  }

  if (!open) {
    return (
      <button
        className="ai-fab"
        onClick={() => setOpen(true)}
        title="Ask GanttAI"
      >
        ✨
      </button>
    );
  }

  return (
    <div className="ai-chat">
      <div className="ai-chat-head">
        <span className="ai-chat-title">✨ GanttAI</span>
        <div className="ai-chat-head-actions">
          <button
            className="g-iconbtn"
            title="Clear conversation"
            onClick={clearChat}
            disabled={turns.length === 0}
          >
            <IconTrash size={12} />
          </button>
          <button
            className="g-iconbtn"
            title="Close"
            onClick={() => setOpen(false)}
          >
            <IconX size={12} />
          </button>
        </div>
      </div>

      <div className="ai-chat-body" ref={scrollRef}>
        {!available && (
          <div className="ai-chat-empty">
            Firebase AI Logic is not configured.
            <br />
            Run <code>npx firebase-tools init ailogic</code> in the project root.
          </div>
        )}
        {available && turns.length === 0 && (
          <div className="ai-chat-empty">
            Ask me to add projects, tasks, milestones or dependencies.
            <br />
            <em>Es: "crea un progetto Sito Web con 5 task da 3 giorni ciascuno".</em>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`ai-msg ${t.role}`}>
            <div className="ai-msg-text">{t.text}</div>
            {t.pendingOps && t.confirmed === undefined && (
              <div className="ai-msg-confirm">
                <span className="ai-msg-confirm-hint">
                  {describeOps(t.pendingOps)}
                </span>
                <div className="ai-msg-confirm-actions">
                  <button
                    className="ai-confirm-btn ai-confirm-yes"
                    title="Apply changes"
                    onClick={() => confirmTurn(i)}
                  >
                    👍
                  </button>
                  <button
                    className="ai-confirm-btn ai-confirm-no"
                    title="Discard"
                    onClick={() => rejectTurn(i)}
                  >
                    👎
                  </button>
                </div>
              </div>
            )}
            {t.confirmed === false && (
              <div className="ai-msg-meta">✗ Annullato</div>
            )}
            {t.appliedCount !== undefined && t.appliedCount > 0 && (
              <div className="ai-msg-meta">✓ {t.appliedCount} operation(s) applied</div>
            )}
            {t.errors && t.errors.length > 0 && (
              <div className="ai-msg-meta error">
                {t.errors.map((e, k) => <div key={k}>⚠ {e}</div>)}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="ai-msg model">
            <div className="ai-msg-text typing"><span /><span /><span /></div>
          </div>
        )}
        {err && !busy && (
          <div className="ai-chat-error">{err}</div>
        )}
      </div>

      <div className="ai-chat-input">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={available ? "Chiedi a Gemini…" : "AI not configured"}
          rows={2}
          disabled={!available || busy}
        />
        <button
          className="ai-send"
          onClick={busy ? stop : send}
          disabled={!available || (!busy && !input.trim())}
          title={busy ? "Stop" : "Send"}
        >
          {busy ? "■" : "➜"}
        </button>
      </div>
    </div>
  );
}
