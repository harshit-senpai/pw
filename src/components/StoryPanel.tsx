"use client";

import { useId, useMemo, useState } from "react";
import { downloadText, postJson } from "@/lib/client";
import { buildShareableContext } from "@/lib/evidence";
import { storyToMarkdown } from "@/lib/markdown";
import type { StoryState } from "@/lib/workspace";
import { Button, Card, EmptyState, ErrorNote, SectionHeading, Working } from "./ui";
import { useWorkspace } from "./WorkspaceProvider";

const TONES = ["warm", "candid", "playful", "professional"] as const;

export function StoryPanel({ onGoToIngest }: { onGoToIngest: () => void }) {
  const { state, dispatch } = useWorkspace();
  const [tone, setTone] = useState<StoryState["tone"]>(state.story?.tone ?? "warm");
  const [audience, setAudience] = useState(state.story?.audience ?? "friends and colleagues");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const id = useId();

  // Same rule the server enforces, shown up front so the user knows what will be left out.
  const preview = useMemo(
    () => (state.analysis ? buildShareableContext(state.evidence, state.analysis.insights, state.analysis.months) : null),
    [state.evidence, state.analysis],
  );

  if (!state.analysis || !preview) {
    return (
      <EmptyState
        title="Your story comes from your insights"
        body="Analyse your year first. Then you can turn it into something to share, leaving out anything you mark private."
        action={<Button onClick={onGoToIngest}>Bring your year</Button>}
      />
    );
  }

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const data = await postJson<Omit<StoryState, "tone" | "audience">>("/api/story", {
        evidence: state.evidence,
        insights: state.analysis!.insights,
        months: state.analysis!.months,
        headline: state.analysis!.headline,
        tone,
        audience: audience.trim(),
      });
      dispatch({ type: "setStory", story: { ...data, tone, audience: audience.trim() } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!state.story) return;
    try {
      await navigator.clipboard.writeText(storyToMarkdown(state.story.story));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed. Use Download instead.");
    }
  }

  const story = state.story?.story;
  const ex = preview.excluded;

  return (
    <section aria-labelledby="story-title">
      <SectionHeading
        id="story-title"
        title="Your shareable story"
        description="A year-in-review you can post or send. Anything marked private, and any insight built on private items, is removed on the server before the story is written."
      />

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
          className="grid gap-4 md:grid-cols-[auto_1fr]"
        >
          <fieldset>
            <legend className="text-sm font-medium">Tone</legend>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {TONES.map((t) => (
                <label
                  key={t}
                  className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm capitalize has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent ${tone === t ? "border-accent bg-accent text-white" : "border-line bg-card"}`}
                >
                  <input type="radio" name={`${id}-tone`} value={t} checked={tone === t} onChange={() => setTone(t)} className="sr-only" />
                  {t}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`${id}-aud`} className="block text-sm font-medium">
              Who is it for?
            </label>
            <input
              id={`${id}-aud`}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              maxLength={200}
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <p className="rounded-lg bg-paper px-3 py-2 text-sm" aria-live="polite">
              <span className="font-semibold">Left out of the story:</span> {ex.evidence} private item{ex.evidence === 1 ? "" : "s"},{" "}
              {ex.insights} insight{ex.insights === 1 ? "" : "s"} (private, withdrawn, or built on private items) and {ex.months}{" "}
              month summar{ex.months === 1 ? "y" : "ies"}.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Button type="submit" busy={busy} disabled={preview.evidence.length === 0}>
                {story ? "Rewrite story" : "Write my story"}
              </Button>
              <Working active={busy} label="Writing your story…" />
            </div>
          </div>
        </form>
      </Card>
      <div className="mt-3">
        <ErrorNote message={error} onRetry={generate} />
      </div>

      {story && (
        <article className="mx-auto mt-8 max-w-3xl rounded-3xl border border-line bg-card px-6 py-10 sm:px-12">
          <div className="mb-8 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={copy}>
              {copied ? "Copied" : "Copy as Markdown"}
            </Button>
            <Button variant="secondary" onClick={() => downloadText("year-in-review.md", storyToMarkdown(story))}>
              Download
            </Button>
          </div>
          <h3 className="font-display text-4xl leading-tight tracking-tight">{story.title}</h3>
          <p className="mt-3 text-lg text-muted italic">{story.subtitle}</p>

          {story.by_the_numbers.length > 0 && (
            <dl className="my-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {story.by_the_numbers.map((n) => (
                <div key={n.label} className="flex flex-col rounded-xl bg-paper p-4">
                  <dt className="text-sm text-muted">{n.label}</dt>
                  <dd className="order-first font-display text-2xl">{n.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {story.sections.map((s) => (
            <section key={s.heading} className="mt-8">
              <h4 className="font-display text-2xl">{s.heading}</h4>
              <p className="mt-3 text-lg leading-relaxed whitespace-pre-wrap">{s.body}</p>
            </section>
          ))}
          <p className="mt-10 border-t border-line pt-6 font-display text-xl">{story.closing}</p>
        </article>
      )}
    </section>
  );
}
