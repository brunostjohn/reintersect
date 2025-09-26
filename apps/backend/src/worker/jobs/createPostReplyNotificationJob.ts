import { z } from "zod";
import { createJob } from "./job";
import { db, redis } from "@/db";
import type { ChainableCommander } from "ioredis";
import {
  NotificationType,
  type Prisma,
  type TeamMessageBoardPost,
  type TeamMessageBoardPostComment,
  type User,
} from "@reintersect/database";
import { convertToMarkdown } from "@/markdownConvert";
import { JSONContent } from "@tiptap/core";
import removeMarkdown from "remove-markdown";
import { appUrl } from "@/utils";
import { getFile } from "@/fs";
import { backgroundJobs } from "@/worker/queue";
import { stringify } from "superjson";

const getPeopleToNotify = async (postId: string) => {
  const { result: members } = await db.teamMessageBoardPostSubscriber.findMany({
    where: {
      postId,
      receiveNotifications: true,
    },
  });

  return members.map(({ memberId }) => memberId);
};

const getDigestArrayKey = (postId: string, memberId: string) =>
  `reintersect::digests::postReplies::${postId}::${memberId}`;
const getDigestDateTimeKey = (postId: string, memberId: string) =>
  `reintersect::digests::postReplies::${postId}::${memberId}::datetime`;

const checkIfHasDigestKeySingle = (
  postId: string,
  memberId: string,
  pipeline: ChainableCommander
) => pipeline.get(getDigestDateTimeKey(postId, memberId));

const checkIfHasDigestKey = async (postId: string, memberIds: string[]) => {
  const pipeline = redis.pipeline();
  memberIds.forEach((memberId) => checkIfHasDigestKeySingle(postId, memberId, pipeline));
  const hasDigestKey = (await pipeline.exec())?.map(([_, result], index) => ({
    memberId: memberIds[index],
    hasDigestKey: !!(result as string),
  }));
  if (!hasDigestKey) {
    throw new Error("Failed to get hasDigestKey");
  }

  return hasDigestKey;
};

const notifyWithoutDigestKey = (
  post: TeamMessageBoardPost & { author: { user: User }; team: { slug: string } },
  reply: TeamMessageBoardPostComment & { author: { user: User; id: string } },
  memberId: string,
  pipeline: ChainableCommander
) => {
  pipeline.set(getDigestDateTimeKey(post.id, memberId), new Date().toISOString());

  const postTitleUnmarked = removeMarkdown(convertToMarkdown(post.title as JSONContent, "title"));
  const replyContentUnmarked = removeMarkdown(
    convertToMarkdown(reply.content as JSONContent, "comments")
  );

  const notification = {
    subject: `${reply.author.user.firstName} replied to "${postTitleUnmarked}".`,
    body: `${reply.author.user.firstName}: ${replyContentUnmarked}`,
    redirectUrl: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}#${reply.id}`,
    data: {
      circleId: post.teamId,
      workflow: "new-post-reply",
      workflowVariant: "single",
      tags: ["circles", "posts"],
      postId: post.id,
      replyAuthor: {
        firstName: reply.author.user.firstName,
        lastName: reply.author.user.lastName,
        avatar: getFile({ key: reply.author.user.image }),
        id: reply.author.id,
      },
    },
    avatar: reply.author.user.image ? getFile({ key: reply.author.user.image }) : null,
    memberId,
    notificationType: NotificationType.NewPostReply,
  } satisfies Omit<Prisma.NotificationCreateInput, "member"> & { memberId: string };

  return notification;
};

const notifyWithDigestKey = (
  post: TeamMessageBoardPost & { author: { user: User }; team: { slug: string } },
  reply: TeamMessageBoardPostComment & { author: { user: User } },
  memberId: string,
  pipeline: ChainableCommander
) => {
  pipeline.lpush(getDigestArrayKey(post.id, memberId), reply.id);
};

const getPostAndReply = async (postId: string, replyId: string) => {
  const { result: post } = await db.teamMessageBoardPost.findUnique({
    where: {
      id: postId,
    },
    include: {
      author: {
        include: {
          user: true,
        },
      },
      team: true,
    },
  });

  if (!post) {
    throw new Error("Post not found");
  }

  const { result: reply } = await db.teamMessageBoardPostComment.findUnique({
    where: {
      id: replyId,
    },
    include: {
      author: {
        include: {
          user: true,
        },
      },
    },
  });
  if (!reply) {
    throw new Error("Reply not found");
  }
  return { post, reply };
};

const addSendDigestedPostReplyNotificationJobs = async (postId: string, memberIds: string[]) => {
  await backgroundJobs.addBulk(
    memberIds.map((memberId) => ({
      name: `create-send-digested-post-reply-notification-${postId}-${memberId}`,
      data: {
        postId,
        memberId,
      },
      opts: {
        delay: 1000 * 60 * 5,
        deduplication: {
          id: `${postId}-${memberId}`,
        },
      },
    }))
  );
};

const publishNotifications = (
  notifications: (Omit<Prisma.NotificationCreateInput, "member"> & { memberId: string })[],
  txn: ChainableCommander
) => {
  notifications.forEach((notification) =>
    txn.publish(
      `reintersect::notifications::${notification.memberId}`,
      stringify({
        type: "notification",
        notification,
      })
    )
  );
};

export const createPostReplyNotificationJob = createJob({
  id: "create-post-reply-notification",
  payload: z.object({
    postId: z.string(),
    replyId: z.string(),
  }),
  run: async ({ postId, replyId }) => {
    const { post, reply } = await getPostAndReply(postId, replyId);

    const peopleToNotify = await getPeopleToNotify(postId);
    const hasDigestKey = await checkIfHasDigestKey(postId, peopleToNotify);

    const peopleToNotifyWithoutDigestKey = hasDigestKey
      .filter(({ hasDigestKey }) => !hasDigestKey)
      .map(({ memberId }) => memberId);
    const peopleToNotifyWithDigestKey = hasDigestKey
      .filter(({ hasDigestKey }) => hasDigestKey)
      .map(({ memberId }) => memberId);

    const txn = redis.multi();

    if (peopleToNotifyWithoutDigestKey.length > 0) {
      const notifications = peopleToNotifyWithoutDigestKey.map((memberId) =>
        notifyWithoutDigestKey(post, reply, memberId, txn)
      );

      await db.notification.createMany({
        data: notifications,
      });

      publishNotifications(notifications, txn);

      await addSendDigestedPostReplyNotificationJobs(postId, peopleToNotifyWithoutDigestKey);
    }

    if (peopleToNotifyWithDigestKey.length > 0) {
      peopleToNotifyWithDigestKey.forEach((memberId) =>
        notifyWithDigestKey(post, reply, memberId, txn)
      );
    }

    await txn.exec();
  },
});
