import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { OnboardUserInMarketingDefinition } from "#jobDefinitions/onboardUserInMarketing";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

export const OnboardUserInMarketing = implementJob(OnboardUserInMarketingDefinition, {
  run: Effect.fn("OnboardUserInMarketingJob.run")(function* ({ userId, source }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ userId, source });

    const user = yield* db.user.findUniqueOrThrow({ where: { id: userId } });

    yield* marketing
      .onboardUser({
        user,
        source,
        mailingLists: {
          productUpdates: true,
        },
      })
      .pipe(
        Effect.tap(() => marketing.captureEvent("userOnboarded", { user, source })),
        // Timestamp property so the "finish your profile" nudge can filter
        // `onboardingCompletedAt is empty`. Onboarding completes once.
        Effect.tap(() =>
          marketing.updateUserProperties({
            user,
            onboardingCompletedAt: new Date().toISOString(),
          }),
        ),
        withExternalServiceResilience("Failed to onboard user in marketing", { userId, source }),
      );
  }),
});
