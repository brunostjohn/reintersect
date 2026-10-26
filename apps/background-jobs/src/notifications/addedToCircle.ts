import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { addedToCircleSignals } from "#activity/signals/circleKinds";
import { createNotification } from "#lib/notifications/index";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { NotificationKeys } from "#notifications/utils";

export const AddedToCircleNotification = createNotification({
  id: "added-to-circle",
  activity: addedToCircleSignals,
  payload: Schema.Struct({
    teamId: Schema.String,
    memberId: Schema.String,
  }),
  membersToNotify: Effect.fn("AddedToCircleNotification.membersToNotify")(function* (
    { memberId, teamId },
    { actorId },
  ) {
    if (memberId === actorId) return [];

    const db = yield* PrismaService;
    const teamMember = yield* db.teamMember.findUnique({
      where: {
        teamId_memberId: { teamId, memberId },
        disabled: false,
        member: { deactivated: false },
      },
      select: { memberId: true },
    });

    return teamMember ? [memberId] : [];
  }),

  create: Effect.fn("AddedToCircleNotification.create")(function* ({ teamId }, { actorId }) {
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
      deleteKeys: [NotificationKeys.team(teamId)],
      readKeys: [NotificationKeys.team(teamId)],
      subject: `${addedBy.user.firstName} added you to ${team.emoji}${team.name}.`,
      body: `You've been added to the circle ${team.name}.`,
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(addedBy.user) }),
      data: {
        circleId: teamId,
        circleName: team.name,
        circleEmoji: team.emoji,
        workflow: "added-to-circle",
        tags: ["circles"],
        actor: {
          id: addedBy.id,
          firstName: addedBy.user.firstName,
          lastName: addedBy.user.lastName,
        },
      },
      redirectUrl: `${appUrl}/circles/${team.slug}`,
    };
  }),
});
