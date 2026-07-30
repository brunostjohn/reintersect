import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { NotificationKeys } from "#notifications/utils";

export const AddedToCircleNotification = createNotification({
  id: "added-to-circle",
  payload: Schema.Struct({
    teamId: Schema.String,
    memberId: Schema.String,
  }),
  membersToNotify: Effect.fn("AddedToCircleNotification.membersToNotify")(function* (
    { memberId },
    { actorId },
  ) {
    if (memberId === actorId) {
      return yield* Effect.succeed([]);
    }
    const db = yield* PrismaService;
    const member = yield* db.member.findUnique({
      where: {
        id: memberId,
        deactivated: false,
      },
    });
    if (!member) {
      return yield* Effect.succeed([]);
    }
    return yield* Effect.succeed([memberId]);
  }),

  create: Effect.fn("AddedToCircleNotification.create")(function* (
    { teamId, memberId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const team = yield* db.team.findUniqueOrThrow({
      where: { id: teamId },
    });
    const addedBy = yield* db.member.findUniqueOrThrow({
      where: { id: actorId },
      include: { user: true },
    });

    return {
      tags: ["circles"],
      deleteKeys: [NotificationKeys.team(teamId), NotificationKeys.teamMember(teamId, memberId)],
      readKeys: [NotificationKeys.team(teamId)],
      subject: `${addedBy.user.firstName} added you to ${team.emoji}${team.name}.`,
      body: `You've been added to the circle ${team.name}.`,
      avatar: yield* getFileIfKey({ key: addedBy.user.image }),
      data: {
        circleId: teamId,
        circleName: team.name,
        circleEmoji: team.emoji,
        workflow: "added-to-circle",
        tags: ["circles"],
      },
      redirectUrl: `${appUrl}/circles/${team.slug}`,
    };
  }),
});
