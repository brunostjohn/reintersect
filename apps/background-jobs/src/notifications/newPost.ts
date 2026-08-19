import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, assert } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { resolveNewPostRecipients } from "#notifications/postNotificationRecipients";
import { NotificationKeys } from "#notifications/utils";

export const NewPostNotification = createNotification({
  id: "new-circle-post",
  payload: Schema.Struct({
    excludedMemberIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
    postId: Schema.String,
  }),
  membersToNotify: (payload, { actorId }) => resolveNewPostRecipients({ ...payload, actorId }),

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
      redirectUrl: getConversationPermalink({
        origin: appUrl,
        postId,
        teamSlug: post.team.slug,
      }),
    };
  }),
});
