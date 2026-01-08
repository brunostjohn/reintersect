import assert from "node:assert";
import { z } from "zod";
import { createNotificationJob } from "@/worker/notifications/lib";
import { db } from "@/db";
import { appUrl, objectIf } from "@/utils";
import { getFile } from "@/fs";

export const newPostNotification = createNotificationJob({
  id: "new-circle-post",
  payload: z.object({
    postId: z.string(),
  }),
  membersToNotify: async ({ postId }, actorId) => {
    const { result: members } = await db.teamMember.findMany({
      where: {
        memberId: objectIf(!!actorId, {
          not: actorId,
        }),
        subscribed: true,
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
  },
  create: async ({ postId }) => {
    const { result: post } = await db.teamMessageBoardPost.findUniqueOrThrow({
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

    assert(post.aiGeneratedSummary, "Post has no summary!");

    return {
      tags: ["circles", "posts"],
      deleteKeys: [`team::${post.team.id}`, `post::${postId}`],
      subject: `New conversation in ${post.team.emoji}${post.team.name}.`,
      body: post.aiGeneratedSummary,
      avatar: getFile({ key: post.author.user.image }),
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
  },
});
