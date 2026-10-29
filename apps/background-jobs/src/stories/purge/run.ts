import type { Cause } from "effect";
import type { PurgeStoryEvidenceInput } from "./types.ts";
import { Array, Effect, Option } from "effect";
import { invalidateStoryPublicLinks } from "#publicLinks/invalidation";
import { refreshStoryPublicLinks } from "#publicLinks/storyRefresh";
import { StoryCollabClient } from "#stories/collab/client";
import { STORY_PURGE_REQUEUE_DELAYS } from "#stories/jobs/contract";
import { StoryScheduling } from "#stories/scheduling";
import { citingStories } from "./citations.ts";
import { purgeStoryDoc } from "./doc.ts";
import { StoryEvidencePurgeRejectedError } from "./errors.ts";
import { scrubPurgedPassageAnchors } from "./reactions.ts";
import { expandAgentChats, normalizeEvidenceRefs, purgeWriteId } from "./refs.ts";
import { scrubStoryRows } from "./rows.ts";
import { retireCitedStoryMemories } from "./storyMemories.ts";
import { StoryDocPurge } from "./types.ts";

const STORY_PURGE_CONCURRENCY = 4;

export const runEvidencePurge = Effect.fn("stories.purge.run")(function* ({
  organizationId,
  refs,
  restartKey,
}: PurgeStoryEvidenceInput) {
  const scheduling = yield* StoryScheduling;
  const collab = yield* StoryCollabClient;

  const expanded = yield* expandAgentChats(refs);
  const storyMemories = yield* retireCitedStoryMemories({ organizationId, refs: expanded });
  const stories = yield* citingStories({ organizationId, refs: expanded });
  const rows = yield* scrubStoryRows({
    organizationId,
    refs: expanded,
    citingStoryIds: Array.map(stories, ({ storyId }) => storyId),
  });

  const outcomes = yield* Effect.forEach(
    stories,
    (story) =>
      purgeStoryDoc({
        storyId: story.storyId,
        refs: Array.match(normalizeEvidenceRefs([...story.refs, ...refs]), {
          onEmpty: () => story.refs,
          onNonEmpty: (each) => each,
        }),
        writeId: purgeWriteId({ storyId: story.storyId, refs, restartKey }),
      }),
    { concurrency: STORY_PURGE_CONCURRENCY },
  );
  const rejected = Array.map(
    Array.filter(outcomes, StoryDocPurge.$is("Rejected")),
    ({ storyId }) => storyId,
  );
  const purged = Array.filter(outcomes, StoryDocPurge.$is("Purged"));
  const thinned = Array.filterMap(purged, (story) =>
    Option.liftPredicate(
      story.storyId,
      (storyId) => story.droppedMachineText && !Array.contains(rows.clearedStoryIds, storyId),
    ),
  );

  yield* Effect.forEach(
    purged,
    ({ storyId, result }) => scrubPurgedPassageAnchors({ storyId, result }),
    { discard: true },
  );
  yield* Effect.forEach(
    thinned,
    (storyId) => scheduling.markStoryDirty({ storyId, urgency: "normal" }),
    { discard: true },
  );
  yield* Effect.forEach(
    purged,
    ({ storyId }) =>
      refreshStoryPublicLinks({
        organizationId,
        storyId,
        readUngated: collab.read({ storyId, request: { gates: [] } }),
      }),
    { discard: true },
  );
  yield* invalidateStoryPublicLinks({
    storyIds: Array.filterMap(outcomes, (outcome) =>
      StoryDocPurge.$is("Purged")(outcome) ? Option.none() : Option.some(outcome.storyId),
    ),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.purge.refs": refs.length,
    "stories.purge.expanded_refs": expanded.length,
    "stories.purge.stories": stories.length,
    "stories.purge.missing": Array.filter(outcomes, StoryDocPurge.$is("Missing")).length,
    "stories.purge.rejected": rejected.length,
    "stories.purge.where_stands_cleared": rows.clearedStoryIds.length,
    "stories.purge.rewrites": thinned.length,
    "stories.purge.story_memories": storyMemories,
  });

  if (Array.isNonEmptyReadonlyArray(rejected)) {
    return yield* new StoryEvidencePurgeRejectedError({ storyIds: rejected });
  }
});

export const requeueExhaustedEvidencePurge = Effect.fn("stories.purge.requeueExhausted")(function* (
  { organizationId, refs, restartKey, requeue }: PurgeStoryEvidenceInput,
  cause: Cause.Cause<unknown>,
) {
  const scheduling = yield* StoryScheduling;

  const attempt = (requeue ?? 0) + 1;
  const delay = Array.get(STORY_PURGE_REQUEUE_DELAYS, attempt - 1);

  yield* Effect.logError("Couldn't purge deleted evidence from stories", {
    organizationId,
    refs: refs.length,
    kinds: Array.dedupe(Array.map(refs, ({ kind }) => kind)),
    requeued: Option.isSome(delay),
    requeue: attempt,
    cause,
  });
  yield* Effect.transposeMapOption(delay, (each) =>
    scheduling.requestEvidencePurge({
      organizationId,
      refs,
      ...(restartKey === undefined ? {} : { restartKey }),
      requeue: { attempt, delay: each },
    }),
  );
});
