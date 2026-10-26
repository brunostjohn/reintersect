import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { markActivityUnavailable } from "#activity/settleRows";
import { RemoveCircleMemberNotificationsDefinition } from "#jobDefinitions/removeCircleMemberNotifications";
import { implementJob } from "#lib/jobs/index";
import { deleteMemberNotificationsByDeleteKey } from "#lib/notifications/cleanup";

export const RemoveCircleMemberNotifications = implementJob(
  RemoveCircleMemberNotificationsDefinition,
  {
    run: Effect.fn("RemoveCircleMemberNotificationsJob.run")(function* ({
      revocations,
      revokedAt,
    }) {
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

            yield* Effect.all([
              deleteMemberNotificationsByDeleteKey({
                createdBefore: new Date(revokedAt),
                deleteKey: NotificationKeys.team(teamId),
                memberId,
              }),
              markActivityUnavailable({ memberId, circleId: teamId, at: revokedAt }),
            ]).pipe(Effect.when(() => !activeMembership));
          }),
        { concurrency: 8, discard: true },
      );
    }),
  },
);
