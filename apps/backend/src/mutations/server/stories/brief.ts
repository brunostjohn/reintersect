import type { SessionCtx } from "@reintersect/zero/helpers";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { defer } from "@reintersect/effect/utils";
import { StoryRequestBriefArgsSchema, storyClientMutators } from "@reintersect/zero/mutations";
import { Clock, Duration, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const STORY_BRIEF_VIEWER_BUCKET = Duration.hours(2);

const scheduleViewerBrief = Effect.fn("stories.scheduler.requestViewerBrief")(function* ({
  orgId,
  memberId,
}: SessionCtx) {
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  const bucketMs = Duration.toMillis(STORY_BRIEF_VIEWER_BUCKET);
  const bucket = Math.floor(nowMs / bucketMs);
  const skipped = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't schedule story work", {
      operation: "requestViewerBrief",
      organizationId: orgId,
      memberId,
      error: _tag,
    });

  yield* schedule("write-story-brief", {
    payload: {
      organizationId: orgId,
      trigger: "viewer",
      memberId,
      windowEndedAt: bucket * bucketMs,
    },
    idempotencyKey: `${memberId}-viewer-${bucket}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 60_000, jitter: 0.2 },
  }).pipe(Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }));
});

export const storyBriefServerMutators = {
  requestBrief: defineServerEffectMutator(
    StoryRequestBriefArgsSchema,
    Effect.fn("stories.requestBrief.server")(function* ({ args, ctx }) {
      const { requested } = yield* storyClientMutators.requestBrief.effect({ args, ctx });

      yield* defer(scheduleViewerBrief(ctx)).pipe(Effect.when(() => requested));
    }),
  ),
};
