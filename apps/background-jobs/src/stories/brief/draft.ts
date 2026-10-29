import type { StoryBriefDraft, StoryBriefMaterial } from "./types.ts";
import { Effect, Option } from "effect";
import { runStoryTask } from "#stories/task/run";
import { storyBriefNotes, storyBriefTitleNotes, storyBriefWordingNotes } from "./notes.ts";
import {
  STORY_BRIEF_INSTRUCTIONS,
  STORY_BRIEF_PROMPT_VERSION,
  StoryBriefModelOutputSchema,
} from "./prompt.ts";
import { draftBriefSentences, storyBriefProblems } from "./sentences.ts";

export interface WriteKeyBriefOptions {
  readonly organizationId: string;
  readonly material: StoryBriefMaterial;
  readonly privacy: boolean;
}

export const writeKeyBrief = Effect.fn("stories.brief.writeKey")(function* ({
  organizationId,
  material,
  privacy,
}: WriteKeyBriefOptions) {
  const result = yield* runStoryTask({
    task: "brief",
    organizationId,
    schema: StoryBriefModelOutputSchema,
    prompt: { instructions: STORY_BRIEF_INSTRUCTIONS, user: material.user },
    problems: storyBriefProblems(material.handles),
    repairOnly: storyBriefNotes(material.handles),
    promptVersion: STORY_BRIEF_PROMPT_VERSION,
    privacy,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.brief.wording_notes_left": storyBriefWordingNotes(material.handles)(result.value)
      .length,
    "stories.brief.unnamed_titles": storyBriefTitleNotes(material.handles)(result.value).length,
  });

  return {
    sentences: draftBriefSentences(material.handles, result.value),
    model: result.model,
    promptVersion: STORY_BRIEF_PROMPT_VERSION,
    costUsd: result.costUsd,
    latencyMs: Math.round(result.latencyMs),
    copiedFromBriefId: Option.none(),
  } satisfies StoryBriefDraft;
});
