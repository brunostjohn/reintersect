import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { resolveTrialPhaseEvent } from "#jobs/trialPhase";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

/**
 * Emits a trial-lifecycle event to Loops. Scheduled as a delayed job when the
 * auto-trial is created, and re-validates the subscription at fire time so that
 * trials which have since converted or been cancelled are skipped (the Stripe
 * webhook keeps the local subscription status fresh).
 */
export const RecordTrialStatusInMarketing = createJob({
  id: "record-trial-status-in-marketing",
  payload: Schema.Struct({
    subscriptionId: Schema.String,
    userId: Schema.String,
    phase: Schema.Literal("endingSoon", "ended"),
  }),
  run: Effect.fn("RecordTrialStatusInMarketingJob.run")(function* ({
    subscriptionId,
    userId,
    phase,
  }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ subscriptionId, userId, phase });

    const subscription = yield* db.subscription.findUnique({ where: { id: subscriptionId } });

    // Re-validate at fire time: only emit while still trialing and the phase
    // matches where we are relative to trialEnd. Pure logic lives in
    // resolveTrialPhaseEvent so it can be unit-tested without a DB.
    const result = resolveTrialPhaseEvent(subscription, phase);

    if (Option.isNone(result)) {
      yield* Effect.logDebug("Skipping trial marketing event", {
        subscriptionId,
        status: subscription?.status,
        phase,
      });
      return;
    }

    const { event, trialEnd } = result.value;

    const user = yield* db.user.findUniqueOrThrow({ where: { id: userId } });

    yield* marketing.captureEvent(event, { user, trialEnd }).pipe(
      withExternalServiceResilience("Failed to record trial status in marketing", {
        subscriptionId,
        userId,
        phase,
      }),
    );
  }),
});
