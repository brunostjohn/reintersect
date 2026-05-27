import { BackgroundJobs, CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { AnalyticsService, MeilisearchService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { Effect } from "effect";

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
  const meilisearch = yield* MeilisearchService;
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;
  const session = analytics.sessionFromCtx({ memberId, userId, orgId }, { circleId: teamId });

  yield* defer(
    schedule("remove-notifications", {
      payload: { deleteKey: CreateTeamDeleteKey(teamId) },
      idempotencyKey: teamId,
    }),
  );

  const task = yield* meilisearch.circles.deleteDocument(teamId);
  yield* Effect.log(task, "Deleted team from MeiliSearch");

  yield* defer(
    session.capture("circle_deleted", {
      circle_id: teamId,
    }),
  );
});
