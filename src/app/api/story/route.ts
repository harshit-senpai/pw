import { callStructured } from "@/lib/ai";
import { AppError } from "@/lib/errors";
import { buildShareableContext, mapStrings, stripCitations } from "@/lib/evidence";
import { route } from "@/lib/http";
import { formatEvidence, STORY_SYSTEM, storyTask } from "@/lib/prompts";
import { StoryOutput, StoryRequest, type StoryResponse } from "@/lib/schemas";

export const maxDuration = 300;

/**
 * Writes the shareable story. Private evidence, private insights and anything that
 * cites private evidence are removed here, before the model sees them.
 */
export const POST = route({ scope: "story", limit: 6, body: StoryRequest }, async (body, request) => {
  const shareable = buildShareableContext(body.evidence, body.insights, body.months);
  if (shareable.evidence.length === 0) {
    throw new AppError("Everything is marked private, so there is nothing to share.", 422);
  }

  const story = await callStructured({
    system: STORY_SYSTEM,
    // No ids in the story's evidence, so there is nothing for the writer to cite.
    context: formatEvidence(shareable.evidence, { withIds: false }),
    task: storyTask(shareable.insights, shareable.months, body.tone, body.audience),
    schema: StoryOutput,
    effort: "medium",
    signal: request.signal,
  });
  // Belt and braces: readers of a shared story never see citation markers.
  return { story: mapStrings(story, stripCitations) } satisfies StoryResponse;
});
