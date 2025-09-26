import { db } from "@/db";
import { createNotificationJob } from "@/notifications";
import { appUrl } from "@/utils";
import { NotificationType } from "@reintersect/database";

export interface CreateNewCirclePostNotificationOptions {
  actorMemberId: string;
  circleId: string;
  circleName: string;
  circleEmoji: string;
  postId: string;
}

export const createNewCirclePostNotification = async ({
  actorMemberId,
  circleId,
  circleName,
  circleEmoji,
  postId,
}: CreateNewCirclePostNotificationOptions) => {
  const { result: membersToNotify } = await db.teamMember.findMany({
    where: {
      teamId: circleId,
      subscribed: true,
    },
  });

  const { result: post } = await db.teamMessageBoardPost.findUnique({
    where: {
      id: postId,
      teamId: circleId,
    },
  });

  if (!post) {
    throw new Error("Post not found");
  }

  await createNotificationJob({
    evaluateMembersToNotify: membersToNotify
      .map(({ memberId }) => memberId)
      .filter((id) => id !== actorMemberId),
    tags: ["circles"],
    actorMemberId,
    subject: `New conversation in ${circleEmoji}${circleName}.`,
    body: post.aiGeneratedSummary!,
    data: {
      circleId,
      circleName,
      circleEmoji,
      postId,
      workflow: "new-circle-post",
      tags: ["circles"],
    },
    redirectUrl: `${appUrl}/circles/${circleId}/conversation/${postId}`,
    notificationType: NotificationType.NewCirclePost,
  });
};
