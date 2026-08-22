import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { deleteMemberNotificationsByDeleteKey } from "#lib/notifications/cleanup";

export const RemoveCircleMemberNotifications = createJob({
  id: "remove-circle-member-notifications",
  payload: Schema.Struct({
    revocations: Schema.Array(
      Schema.Struct({
        teamId: Schema.String,
        memberId: Schema.String,
      }),
    ),
    revokedAt: Schema.Int,
  }),
  run: Effect.fn("RemoveCircleMemberNotificationsJob.run")(function* ({ revocations, revokedAt }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ revocationCount: revocations.length, revokedAt });

    yield* Effect.forEach(
      revocations,
      ({ teamId, memberId }) =>
        Effect.gen(function* () {
          const activeMembership = yield* db.teamMember.findUnique({
            where: {
              teamId_memberId: { teamId, memberId },
              disabled: false,
              member: { deactivated: false },
            },
            select: { id: true },
          });

          yield* deleteMemberNotificationsByDeleteKey({
            createdBefore: new Date(revokedAt),
            deleteKey: NotificationKeys.team(teamId),
            memberId,
          }).pipe(Effect.when(() => !activeMembership));
        }),
      { concurrency: 8, discard: true },
    );
  }),
});
