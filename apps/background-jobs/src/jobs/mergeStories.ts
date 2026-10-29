import { Effect } from "effect";
import { MergeStoriesDefinition } from "#jobDefinitions/mergeStories";
import { implementJob } from "#lib/jobs/index";
import { runPersonMerge } from "#stories/merge/person";
import { revertPersonMerge } from "#stories/merge/revert";

export const MergeStories = implementJob(MergeStoriesDefinition, {
  run: Effect.fn("MergeStoriesJob.run")(function* (payload) {
    const outcome = yield* runPersonMerge(payload);

    yield* Effect.annotateCurrentSpan("stories.merge.outcome", outcome._tag);
  }),
  onFinalFailure: ({ organizationId, storyId, intoStoryId }) =>
    revertPersonMerge({ organizationId, storyId, intoStoryId, reason: "failed" }),
});
