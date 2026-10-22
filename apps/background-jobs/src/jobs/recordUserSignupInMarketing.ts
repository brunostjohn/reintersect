import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { RecordUserSignupInMarketingDefinition } from "#jobDefinitions/recordUserSignupInMarketing";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

/**
 * Creates the Loops contact at signup (before onboarding completes) and emits
 * `userSignedUp`. This lets Loops nudge users who sign in but never finish their
 * profile; the campaign should exit once `userOnboarded` fires so prompt
 * completers are never emailed. No mailing list is set here — that happens at
 * onboarding completion via `onboard-user-in-marketing`.
 */
export const RecordUserSignupInMarketing = implementJob(RecordUserSignupInMarketingDefinition, {
  run: Effect.fn("RecordUserSignupInMarketingJob.run")(function* ({ userId }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ userId });

    const user = yield* db.user.findUniqueOrThrow({ where: { id: userId } });

    yield* marketing.onboardUser({ user }).pipe(
      Effect.tap(() => marketing.captureEvent("userSignedUp", { user })),
      withExternalServiceResilience("Failed to record user signup in marketing", { userId }),
    );
  }),
});
