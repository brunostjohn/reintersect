import type { StoryHumanEditSession } from "@reintersect/story-doc";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { StoryHumanEditSessionSchema } from "@reintersect/story-doc";
import { Schema } from "effect";

export const RECORD_STORY_EDIT_JOB = "record-story-edit";

export const NARROW_STORY_BLOCKS_JOB = "narrow-story-blocks";

export const RecordStoryEditPayload = Schema.Struct({ session: StoryHumanEditSessionSchema });

export const NarrowStoryBlocksPayload = Schema.Struct({
  organizationId: Schema.NonEmptyString,
  storyId: Schema.NonEmptyString,
  blockIds: Schema.Array(Schema.NonEmptyString).pipe(Schema.minItems(1)),
  gate: StoryGateSchema,
});

export const STORY_EDIT_RECORD_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const storyEditKey = ({
  storyId,
  blockId,
  endedAt,
}: Pick<StoryHumanEditSession, "storyId" | "blockId" | "endedAt">) =>
  `${storyId}-${blockId}-${endedAt}`;
