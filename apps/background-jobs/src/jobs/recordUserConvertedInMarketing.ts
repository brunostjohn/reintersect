import { MarketingService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { RecordUserConvertedInMarketingDefinition } from "#jobDefinitions/recordUserConvertedInMarketing";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

/**
 * Fires the one-time `userConverted` signal on the workspace OWNER's Loops
 * contact the first time the org reaches a real paid subscription: it sets the
 * `convertedAt` set-once anchor and emits `userConverted` exactly once. Ongoing
 * paid-state (`isPaying`/`plan`) and churn/resubscribe transitions are owned by
 * `sync-org-marketing-properties`, so this job stays a pure once-gate.
 */
export const RecordUserConvertedInMarketing = implementJob(
  RecordUserConvertedInMarketingDefinition,
  {
    run: Effect.fn("RecordUserConvertedInMarketingJob.run")(function* ({ organizationId, plan }) {
      const marketing = yield* MarketingService;

      yield* Effect.annotateCurrentSpan({ organizationId, plan });

      yield* marketing.recordConversionOnce({ organizationId, plan }).pipe(
        withExternalServiceResilience("Failed to record user conversion in marketing", {
          organizationId,
          plan,
        }),
      );
    }),
  },
);
