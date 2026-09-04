import { BackgroundJobs, CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { Array, Clock, Effect } from "effect";
import { scheduleCircleSync } from "#meilisearchSync";

interface TeamDeleteSideEffectsArgs {
  memberId: string;
  teamId: string;
  userId: string;
  orgId: string;
}

interface CircleAccessRevocation {
  memberId: string;
  teamId: string;
}

export const scheduleCircleAccessRevoked = Effect.fn("scheduleCircleAccessRevoked")(function* (
  revocation: CircleAccessRevocation | ReadonlyArray<CircleAccessRevocation>,
) {
  const schedule = yield* BackgroundJobs;

  const revocations = Array.ensure(revocation);
  if (Array.isEmptyReadonlyArray(revocations)) return;

  const revokedAt = yield* Clock.currentTimeMillis;

  yield* defer(
    schedule("remove-circle-member-notifications", {
      payload: { revocations, revokedAt },
    }),
  );
});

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
      target_circle_id: teamId,
    }),
  );
});
