import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

export const RecordUserAcceptedInviteInMarketing = createJob({
  id: "record-user-accepted-invite-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    organizationId: Schema.String,
  }),
  run: Effect.fn("RecordUserAcceptedInviteInMarketingJob.run")(function* ({
    userId,
    organizationId,
  }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ userId, organizationId });

    const user = yield* db.user.findUniqueOrThrow({ where: { id: userId } });

    yield* Effect.all(
      [
        marketing.captureEvent("userAcceptedInvite", { user }),
        // Joiners get the same set-once workspace anchor (no owner flag) so the
        // activation nudges reach invited members too.
        marketing.updateUserPropertiesOnce({
          user,
          firstWorkspaceAt: new Date().toISOString(),
        }),
      ],
      { concurrency: "unbounded" },
    ).pipe(
      withExternalServiceResilience("Failed to record accepted invite in marketing", {
        userId,
        organizationId,
      }),
    );
  }),
});
