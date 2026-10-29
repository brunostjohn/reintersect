import type { Cause } from "effect";
import type { NarrowStoryBlocksInput } from "./types.ts";
import { Array, Effect, HashSet, Option } from "effect";
import { dropStoryMentionNotifications } from "#notifications/storyMentionCleanup";
import { coveredStories, storyTargetKey } from "#stories/regate/audience";
import { retireStoryMemories } from "#stories/regate/memoryFacts";
import { narrowSteers, steersOnBlocks } from "#stories/regate/steers";
import { narrowBlockRevisions, narrowMemoryFacts } from "./narrowRows.ts";

export const narrowStoryBlocks = Effect.fn("stories.edits.narrowBlocks")(function* ({
  organizationId,
  storyId,
  blockIds,
  gate,
}: NarrowStoryBlocksInput) {
  const covered = yield* coveredStories({ organizationId, storyIds: [storyId], targets: [gate] });
  const audienceCovered = HashSet.has(covered, storyTargetKey(storyId, gate));

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.narrow.blocks": blockIds.length,
    "stories.narrow.audience_covered": audienceCovered,
  });

  if (audienceCovered) return;

  const blocks = Array.map(blockIds, (blockId) => ({ storyId, blockId }));
  const batch = { gate, target: gate, refs: [], blocks };
  const steers = yield* steersOnBlocks({ organizationId, blocks });
  const steerIds = Array.map(steers, ({ id }) => id);

  const facts = yield* narrowMemoryFacts({ organizationId, gate, steerIds });
  const memoriesRetracted = yield* retireStoryMemories({
    organizationId,
    batch,
    steerIds,
    citingStoryIds: [],
  });
  const steering = yield* narrowSteers({ organizationId, batch, steers });
  const revisions = yield* narrowBlockRevisions({ organizationId, storyId, blockIds, gate });
  const mentions = yield* dropStoryMentionNotifications({
    storyId,
    blockIds,
    keepReadersOf: Option.some(gate),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.narrow.steers": steers.length,
    "stories.narrow.steers_narrowed": steering.steersNarrowed,
    "stories.narrow.guidance_narrowed": steering.guidanceNarrowed,
    "stories.narrow.guidance_retired": steering.guidanceRetired,
    "stories.narrow.memories_retracted": memoriesRetracted,
    "stories.narrow.facts_retracted": facts.factsRetracted,
    "stories.narrow.facts_narrowed": facts.factsNarrowed,
    "stories.narrow.revisions_narrowed": revisions.revisionsNarrowed,
    "stories.narrow.revisions_cleared": revisions.revisionsCleared,
    "stories.narrow.mentions_dropped": mentions.length,
  });
});

export const logNarrowStoryBlocksFailure = (
  { storyId, blockIds }: NarrowStoryBlocksInput,
  cause: Cause.Cause<unknown>,
) =>
  Effect.logError("Couldn't narrow the copies of story text someone made private", {
    storyId,
    blocks: blockIds.length,
    cause,
  });
