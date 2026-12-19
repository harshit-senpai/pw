"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { downloadText, postJson } from "@/lib/client";
import { LIMITS, TONES, type Tone } from "@/lib/constants";
import { buildShareableContext } from "@/lib/evidence";
import { storyToMarkdown } from "@/lib/markdown";
import type { StoryResponse } from "@/lib/schemas";
import type { AnalysisState } from "@/lib/workspace";
import { Button, Card, ErrorNote, SectionHeading, TextInput, Working } from "./ui";
import { useAsyncAction } from "./useAsyncAction";
import { useActions, useWorkspace } from "./WorkspaceProvider";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function StoryPanel({ analysis }: { analysis: AnalysisState }) {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  const [tone, setTone] = useState<Tone>(state.story?.tone ?? "warm");
  const [audience, setAudience] = useState(state.story?.audience ?? "friends and colleagues");
  const [copied, setCopied] = useState(false);
  const { busy, error, setError, run } = useAsyncAction();
  const toneName = useId();

  // Same rule the server enforces, shown up front so the user knows what will be left out.
  const preview = useMemo(
    () => buildShareableContext(state.evidence, analysis.insights, analysis.months),
    [state.evidence, analysis],
  );

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const generate = () =>
    run(async (signal) => {
      const body = { evidence: state.evidence, insights: analysis.insights, months: analysis.months, tone, audience: audience.trim() };
      const { story } = await postJson<StoryResponse>("/api/story", body, signal);
      dispatch({ type: "setStory", story: { story, tone, audience: body.audience } });
    });

  async function copy() {
    if (!state.story) return;
    try {
      await navigator.clipboard.writeText(storyToMarkdown(state.story.story));
      setCopied(true);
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
                  <input type="radio" name={toneName} value={t} checked={tone === t} onChange={() => setTone(t)} className="sr-only" />
                  {t}
                </label>
              ))}
            </div>
          </fieldset>
          <TextInput label="Who is it for?" value={audience} onChange={(e) => setAudience(e.target.value)} maxLength={LIMITS.audience} />
          <div className="md:col-span-2">
            <p className="rounded-lg bg-paper px-3 py-2 text-sm" aria-live="polite">
              <span className="font-semibold">Left out of the story:</span> {plural(ex.evidence, "private item", "private items")},{" "}
              {plural(ex.insights, "insight", "insights")} (private, withdrawn, or built on private items) and{" "}
              {plural(ex.months, "month summary", "month summaries")}.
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
