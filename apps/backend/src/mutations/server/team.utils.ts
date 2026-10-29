import type { PublicLinkPathOptions } from "@reintersect/effect/schema";
import type { StoryEvidenceRef } from "#mutations/server/stories/types";
import {
  BackgroundJobs,
  CreateTeamDeleteKey,
  invalidatePublicLinks,
  invalidatePublicRecaps,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Clock, Effect } from "effect";
import { scheduleCircleSync } from "#meilisearchSync";
import { deferEvidencePurge } from "#mutations/server/stories/evidencePurge";

interface TeamDeleteSideEffectsArgs {
  memberId: string;
  teamId: string;
  userId: string;
  orgId: string;
  publicCallIds: ReadonlyArray<string>;
  publicLinks: ReadonlyArray<PublicLinkPathOptions>;
  connected: boolean;
  storyRefs: ReadonlyArray<StoryEvidenceRef>;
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

export const publicTeamCallIds = Effect.fn("publicTeamCallIds")(function* (teamId: string) {
  const tx = yield* TransactionService;

  const calls = yield* tx.run(
    builder.call.where("teamId", "=", teamId).where(({ cmp, exists, or }) =>
      or(
        cmp("status", "=", "ended"),
        exists("invites", (invites) => invites.where("tokenHash", "IS NOT", null)),
      ),
    ),
  );

  return Array.map(calls, ({ id }) => id);
});

export const hasConnectPeer = Effect.fn("hasConnectPeer")(function* (teamId: string) {
  const tx = yield* TransactionService;

  const peer = yield* tx.run(builder.teamConnectionPeer.where("teamId", "=", teamId).one());

  return peer !== undefined;
});

export const teamDeleteSideEffects = Effect.fn("teamDeleteSideEffects")(function* ({
  memberId,
  teamId,
  userId,
  orgId,
  publicCallIds,
  publicLinks,
  connected,
  storyRefs,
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
  yield* defer(invalidatePublicRecaps({ callIds: publicCallIds }));
  yield* defer(invalidatePublicLinks({ links: publicLinks }));
  yield* schedule("connect-gone-sweep", { payload: {}, idempotencyKey: teamId }).pipe(
    defer,
    Effect.when(() => connected),
  );
  yield* deferEvidencePurge({ organizationId: orgId, refs: storyRefs });
});
