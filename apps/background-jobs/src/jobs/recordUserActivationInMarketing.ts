import { MilestoneSchema } from "@reintersect/effect/schema";
import { MarketingService } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

/**
 * Records a user's first activation milestone (first post, first self-created
 * circle, first member invited) on their Loops contact. The timestamp property
 * is set once (filtered with "is empty" in Loops campaigns to gate "hasn't done
 * X" nudges), and the matching celebration event is emitted only the first time.
 */
export const RecordUserActivationInMarketing = createJob({
  id: "record-user-activation-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    milestone: MilestoneSchema,
  }),
  run: Effect.fn("RecordUserActivationInMarketingJob.run")(function* ({ userId, milestone }) {
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ userId, milestone });

    yield* marketing.recordMilestoneOnce({ userId, milestone }).pipe(
      withExternalServiceResilience("Failed to record user activation in marketing", {
        userId,
        milestone,
      }),
    );
  }),
});
