import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { defer } from "@reintersect/effect/utils";
import { Effect } from "effect";

export interface BriefRefilterRequest {
  readonly organizationId: string;
  readonly memberId: string;
}

const scheduleBriefRefilter = Effect.fn("stories.scheduler.requestBriefRefilter")(function* ({
  organizationId,
  memberId,
}: BriefRefilterRequest) {
  const schedule = yield* BackgroundJobs;

  const skipped = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't schedule story work", {
      operation: "requestBriefRefilter",
      organizationId,
      memberId,
      error: _tag,
    });

  yield* schedule("refilter-story-briefs", {
    payload: { organizationId, memberId },
    idempotencyKey: `${memberId}-${createId()}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
  }).pipe(Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }));
});

export const deferBriefRefilter = (request: BriefRefilterRequest) =>
  defer(scheduleBriefRefilter(request));
