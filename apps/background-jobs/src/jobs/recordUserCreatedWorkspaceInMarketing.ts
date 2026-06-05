import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { arrayIf } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { createJob, withExternalServiceResilience } from "@/lib/jobs";

export const RecordUserCreatedWorkspaceInMarketing = createJob({
  id: "record-user-created-workspace-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    organizationId: Schema.String,
    organizationName: Schema.String,
    trialEndsAt: Schema.optional(Schema.String),
  }),
  run: Effect.fn("RecordUserCreatedWorkspaceInMarketingJob.run")(function* ({
    userId,
    organizationId,
    organizationName,
    trialEndsAt,
  }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ userId, organizationId, organizationName });

    const user = yield* db.user.findUniqueOrThrow({ where: { id: userId } });

    yield* Effect.all(
      [
        marketing.setMailingLists({
          user,
          lists: {
            workspaceUpdates: true,
          },
        }),
        marketing.captureEvent("userCreatedWorkspace", {
          user,
          organizationName,
        }),
        // Owner of a workspace: set-once anchor + owner flag for campaign gating.
        marketing.updateUserPropertiesOnce({
          user,
          firstWorkspaceAt: new Date().toISOString(),
          isWorkspaceOwner: true,
        }),
        // Current trial end (overwrite) for "days left" personalization.
        ...arrayIf(!!trialEndsAt, marketing.updateUserProperties({ user, trialEndsAt })),
      ],
      { concurrency: "unbounded" },
    ).pipe(
      withExternalServiceResilience("Failed to record workspace creation in marketing", {
        userId,
        organizationId,
        organizationName,
      }),
    );
  }),
});
