import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, assert, objectIf } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { NotificationKeys } from "#notifications/utils";

export const NewPostNotification = createNotification({
  id: "new-circle-post",
  payload: Schema.Struct({
    postId: Schema.String,
  }),
  membersToNotify: Effect.fn("NewPostNotification.membersToNotify")(function* (
    { postId },
    { actorId },
  ) {
    const db = yield* PrismaService;

    const members = yield* db.teamMember.findMany({
      where: {
        memberId: objectIf(!!actorId, {
          not: actorId,
        }),
        subscribed: true,
        disabled: false,
        member: {
          deactivated: false,
        },
        team: {
          posts: {
            some: {
              id: postId,
            },
          },
        },
      },
    });

    return members.map(({ memberId }) => memberId);
  }),

  create: Effect.fn("NewPostNotification.create")(function* ({ postId }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: {
        id: postId,
      },
      include: {
        team: true,
        author: {
          include: {
            user: true,
          },
        },
      },
    });

    yield* assert(post.aiGeneratedSummary, "Post has no summary!");

    return {
      tags: ["circles", "posts"],
      deleteKeys: [NotificationKeys.team(post.team.id), NotificationKeys.post(postId)],
      readKeys: [NotificationKeys.post(postId)],
      subject: `New conversation in ${post.team.emoji}${post.team.name}.`,
      body: post.aiGeneratedSummary!,
      avatar: yield* getFileIfKey({ key: post.author.user.image }),
      data: {
        circleId: post.team.id,
        circleName: post.team.name,
        circleEmoji: post.team.emoji,
        postId,
        workflow: "new-circle-post",
        tags: ["circles", "posts"],
      },
      redirectUrl: `${appUrl}/circles/${post.team.slug}/conversation/${postId}`,
    };
  }),
});
