import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { assert } from "@/effectUtils";
import { S3Service } from "@/services";
import { appUrl, objectIf } from "@/utils";
import { createNotification } from "@/worker/lib/notifications";
import { CreatePostDeleteKey, CreateTeamDeleteKey } from "./utils";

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
    const { getFile } = yield* S3Service;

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
      deleteKeys: [CreateTeamDeleteKey(post.team.id), CreatePostDeleteKey(postId)],
      subject: `New conversation in ${post.team.emoji}${post.team.name}.`,
      body: post.aiGeneratedSummary!,
      avatar: yield* getFile({ key: post.author.user.image }),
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
