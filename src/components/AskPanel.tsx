"use client";

import { useEffect, useId, useRef, useState } from "react";
import { postJson, uid } from "@/lib/client";
import type { AskResult, Insight, InsightUpdate } from "@/lib/schemas";
import type { ChatMessage } from "@/lib/workspace";
import { Button, CitedText, ConfidenceBadge, EmptyState, ErrorNote, EvidenceChips, SectionHeading, Working } from "./ui";
import { useWorkspace } from "./WorkspaceProvider";

const SUGGESTIONS = [
  "Which months drained me most, and why?",
  "When was I happiest, and what was going on?",
  "What did I spend the most on, and did it help?",
  "What did I say I'd do that never happened?",
  "What changed after the biggest turning point?",
];

export function AskPanel({
  challenge,
  onChallengeUsed,
  onGoToIngest,
}: {
  challenge: Insight | null;
  onChallengeUsed: () => void;
  onGoToIngest: () => void;
}) {
  const { state, dispatch } = useWorkspace();
  // The panel mounts when its tab opens, so a challenge started from an insight card seeds the form here.
  const [question, setQuestion] = useState(challenge ? `I don't think "${challenge.title}" is right, because ` : "");
  const [challengeId, setChallengeId] = useState<string | undefined>(challenge?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (!challenge) return;
    onChallengeUsed();
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, [challenge, onChallengeUsed]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.chat.length, busy]);

  if (!state.analysis) {
    return (
      <EmptyState
        title="Analyse your year first"
        body="Once the analysis is done you can ask anything about your year, and push back on any conclusion."
        action={<Button onClick={onGoToIngest}>Bring your year</Button>}
      />
    );
  }
  const insights = state.analysis.insights;
  const challenged = insights.find((i) => i.id === challengeId);

  async function send(text = question) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    const userMessage: ChatMessage = { id: uid(), role: "user", content: q, challengeInsightId: challengeId };
    dispatch({ type: "addChat", message: userMessage });
    setQuestion("");
    try {
      const history = state.chat.slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
      const result = await postJson<AskResult & { dropped_citations: string[] }>("/api/ask", {
        evidence: state.evidence,
        insights,
        history,
        question: q,
        challengeInsightId: challengeId,
      });
      dispatch({
        type: "addChat",
        message: { id: uid(), role: "assistant", content: result.answer, result, challengeInsightId: challengeId },
      });
      setChallengeId(undefined);
    } catch (e) {
      setError((e as Error).message);
      setQuestion(q);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="ask-title">
      <SectionHeading
        id="ask-title"
        title="Ask about your year"
        description="Ask anything. Answers cite the items they rest on. To push back on a conclusion, pick it below and say why: it can be kept, revised or withdrawn."
        action={
          state.chat.length > 0 ? (
            <Button variant="secondary" onClick={() => dispatch({ type: "clearChat" })}>
              Clear conversation
            </Button>
          ) : undefined
        }
      />

      <div className="rounded-2xl border border-line bg-card">
        <div role="log" aria-live="polite" aria-label="Conversation" className="max-h-[60vh] min-h-48 space-y-5 overflow-y-auto p-5">
          {state.chat.length === 0 && (
            <div>
              <p className="text-sm text-muted">Try one of these:</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => send(s)}
                      className="rounded-full border border-line bg-paper px-3.5 py-1.5 text-sm hover:border-accent"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {state.chat.map((m) => (
            <Message key={m.id} message={m} insights={insights} />
          ))}
          <Working active={busy} label={challengeId ? "Re-examining the evidence…" : "Looking through your year…"} />
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="border-t border-line p-4"
        >
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor={`${inputId}-challenge`} className="font-medium">
              Challenging:
            </label>
            <select
              id={`${inputId}-challenge`}
              value={challengeId ?? ""}
              onChange={(e) => setChallengeId(e.target.value || undefined)}
              className="max-w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm"
            >
              <option value="">Nothing, just a question</option>
              {insights
                .filter((i) => i.status !== "withdrawn")
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.id}: {i.title}
                  </option>
                ))}
            </select>
          </div>
          {challenged && (
            <p className="mb-2 rounded-lg bg-accent-soft px-3 py-2 text-sm">
              <span className="font-semibold">Current claim:</span> {challenged.claim}
            </p>
          )}
          <label htmlFor={inputId} className="sr-only">
            Your question
          </label>
          <div className="flex items-end gap-3">
            <textarea
              ref={inputRef}
              id={inputId}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={2}
              maxLength={2000}
              placeholder={challengeId ? "Say why you disagree, or add context the data is missing…" : "Ask anything about your year…"}
              className="min-h-12 flex-1 resize-y rounded-xl border border-line bg-white px-3 py-2.5 text-sm"
            />
            <Button type="submit" busy={busy} disabled={!question.trim()}>
              {challengeId ? "Challenge" : "Ask"}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted">Enter to send, Shift+Enter for a new line.</p>
        </form>
      </div>
      <div className="mt-3">
        <ErrorNote message={error} />
      </div>
    </section>
  );
}

function Message({ message, insights }: { message: ChatMessage; insights: Insight[] }) {
  if (message.role === "user") {
    return (
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-3 text-white">
        {message.challengeInsightId && (
          <p className="mb-1 text-xs font-semibold opacity-90">Challenging {message.challengeInsightId}</p>
        )}
        <p className="whitespace-pre-wrap">{message.content}</p>
      </div>
    );
  }
  const r = message.result;
  return (
    <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-paper/60 px-4 py-3">
      <CitedText text={message.content} />
      {r && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ConfidenceBadge level={r.confidence} />
            <EvidenceChips ids={r.evidence_ids} title="Evidence for this answer" />
          </div>
          <CitedText text={r.evidence_note} className="mt-2 text-sm text-muted" />
          {r.insight_updates.map((u) => (
            <UpdateCard
              key={u.insight_id}
              messageId={message.id}
              update={u}
              insight={insights.find((i) => i.id === u.insight_id)}
              resolution={message.resolved?.[u.insight_id]}
            />
          ))}
        </>
      )}
    </div>
  );
}

function UpdateCard({
  messageId,
  update,
  insight,
  resolution,
}: {
  messageId: string;
  update: InsightUpdate;
  insight?: Insight;
  resolution?: "applied" | "dismissed";
}) {
  const { dispatch } = useWorkspace();
  const verb = update.action === "keep" ? "Keep as is" : update.action === "revise" ? "Revise" : "Withdraw";
  return (
    <div className="mt-4 rounded-xl border border-line bg-card p-4">
      <p className="text-xs font-semibold tracking-wide text-accent uppercase">
        {verb}: {update.insight_id} {insight ? `· ${insight.title}` : ""}
      </p>
      <CitedText text={update.reason} className="mt-2 text-sm" />
      {update.action === "revise" && (
        <div className="mt-3 rounded-lg bg-accent-soft p-3 text-sm">
          {update.revised_title && <p className="font-semibold">{update.revised_title}</p>}
          {update.revised_claim && <CitedText text={update.revised_claim} className="mt-1" />}
          {update.revised_confidence && (
            <div className="mt-2">
              <ConfidenceBadge level={update.revised_confidence} />
            </div>
          )}
        </div>
      )}
      {update.action !== "keep" && !resolution && (
        <div className="mt-3 flex gap-2">
          <Button onClick={() => dispatch({ type: "applyUpdate", messageId, update })}>
            {update.action === "revise" ? "Apply revision" : "Withdraw insight"}
          </Button>
          <Button variant="secondary" onClick={() => dispatch({ type: "dismissUpdate", messageId, insightId: update.insight_id })}>
            Keep original
          </Button>
        </div>
      )}
      {resolution && (
        <p className="mt-3 text-sm font-medium text-muted">
          {resolution === "applied" ? "Applied to your insights." : "Original kept."}
        </p>
      )}
    </div>
  );
}
