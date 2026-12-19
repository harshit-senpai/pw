import { callStructured } from "@/lib/ai";
import { buildShareableContext, formatEvidence, stripCitations } from "@/lib/evidence";
import { HttpError, readJson, route } from "@/lib/http";
import { STORY_SYSTEM } from "@/lib/prompts";
import { StoryOutput, StoryRequest } from "@/lib/schemas";

export const maxDuration = 300;

/**
 * Writes the shareable story. Private evidence, private insights and anything that
 * cites private evidence are removed here, before the model sees them.
 */
export const POST = route("story", 6, async (request) => {
  const body = await readJson(request, StoryRequest);
  const shareable = buildShareableContext(body.evidence, body.insights, body.months);
  if (shareable.evidence.length === 0) {
    throw new HttpError("Everything is marked private, so there is nothing to share.", 422);
  }

  const story = await callStructured({
    system: STORY_SYSTEM,
    context: formatEvidence(shareable.evidence),
    task: `<insights>${JSON.stringify(shareable.insights.map(({ kind, title, claim }) => ({ kind, title, claim })))}</insights>
<months>${JSON.stringify(shareable.months.map(({ month, energy, label, why }) => ({ month, energy, label, why })))}</months>
<tone>${body.tone}</tone>
<audience>${body.audience || "friends and colleagues"}</audience>
Write the story.`,
    schema: StoryOutput,
    effort: "medium",
  });

  const clean = {
    title: stripCitations(story.title),
    subtitle: stripCitations(story.subtitle),
    sections: story.sections.map((s) => ({ heading: stripCitations(s.heading), body: stripCitations(s.body) })),
    by_the_numbers: story.by_the_numbers.map((n) => ({ label: stripCitations(n.label), value: stripCitations(n.value) })),
    closing: stripCitations(story.closing),
  };

  return Response.json({ story: clean, excluded: shareable.excluded });
});
