import { BackgroundJobs, CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { scheduleCircleSync } from "@/meilisearchSync";

interface TeamDeleteSideEffectsArgs {
  memberId: string;
  teamId: string;
  userId: string;
  orgId: string;
}

export const teamDeleteSideEffects = Effect.fn("teamDeleteSideEffects")(function* ({
  memberId,
  teamId,
  userId,
  orgId,
}: TeamDeleteSideEffectsArgs) {
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;
  const session = analytics.sessionFromCtx({ memberId, userId, orgId }, { circleId: teamId });

  yield* defer(
    scheduleCircleSync(teamId),
    schedule("remove-notifications", {
      payload: { deleteKey: CreateTeamDeleteKey(teamId) },
      idempotencyKey: teamId,
    }),
  );

  yield* defer(
    session.capture("circle_deleted", {
      circle_id: teamId,
    }),
  );
});
