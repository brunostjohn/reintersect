import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { deleteMemberNotificationsByDeleteKey } from "#lib/notifications/cleanup";

export const RemoveCircleMemberNotifications = createJob({
  id: "remove-circle-member-notifications",
  payload: Schema.Struct({
    teamId: Schema.String,
    memberId: Schema.String,
    revokedAt: Schema.Int,
  }),
  run: Effect.fn("RemoveCircleMemberNotificationsJob.run")(function* ({
    teamId,
    memberId,
    revokedAt,
  }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ teamId, memberId, revokedAt });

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
});
