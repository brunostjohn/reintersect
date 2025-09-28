import { z } from "zod";
import { createNotificationJob } from "./lib";
import { JSONContent } from "@tiptap/core";
import { convertToMarkdown } from "@/markdownConvert";
import removeMarkdown from "remove-markdown";
import { getFile } from "@/fs";
import { appUrl } from "@/utils";
import { db } from "@/db";
import { getModel } from "@/ai";
import { Resource } from "sst";
import { generateText } from "ai";
import { createPostReplySummaryPrompt } from "./postReply.prompt";
import { generateHeading } from "./postReply.utils";
import { log } from "@/log";

export const postReplyNotification = createNotificationJob({
  id: "new-post-reply",
  payload: z.object({
    replyId: z.string(),
  }),
  digest: {
    key: "post-reply",
    amount: 5,
    unit: "minutes",
  },
  membersToNotify: async ({ replyId }, actorId) => {
    const { result: subscribers } = await db.teamMessageBoardPostSubscriber.findMany({
      where: {
        post: {
          comments: {
            some: {
              id: replyId,
            },
          },
        },
        receiveNotifications: true,
        member: actorId
          ? {
              memberId: actorId
                ? {
                    not: actorId,
                  }
                : undefined,
            }
          : undefined,
      },
      include: {
        member: true,
      },
    });

    return subscribers.map(({ member: { memberId } }) => memberId);
  },
  extractId: ({ replyId }) => replyId,
  extractGroupId: async ({ replyId }) => {
    const { result: reply } = await db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: {
        id: replyId,
      },
      include: {
        post: true,
      },
    });

    return reply.post.id;
  },
  createFirst: async ({ replyId }) => {
    const { result: reply } = await db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: {
        id: replyId,
      },
      include: {
        post: {
          include: {
            team: true,
            author: {
              include: {
                user: true,
              },
            },
          },
        },
        author: {
          include: {
            user: true,
          },
        },
      },
    });

    const postTitleUnmarked = removeMarkdown(
      convertToMarkdown(reply.post.title as JSONContent, "title")
    );
    const replyContentUnmarked = removeMarkdown(
      convertToMarkdown(reply.content as JSONContent, "comments")
    );

    return {
      subject: `${reply.author.user.firstName} replied to "${postTitleUnmarked}".`,
      body: `${reply.author.user.firstName}: ${replyContentUnmarked}`,
      avatar: getFile({ key: reply.author.user.image }),
      redirectUrl: `${appUrl}/circles/${reply.post.team.slug}/conversation/${reply.post.id}#${replyId}`,
      tags: ["circles", "posts"],
      data: {
        circleId: reply.post.team.id,
        workflow: "new-post-reply",
        workflowVariant: "single",
        tags: ["circles", "posts"],
        postId: reply.post.id,
        replyAuthor: {
          firstName: reply.author.user.firstName,
          lastName: reply.author.user.lastName,
          avatar: getFile({ key: reply.author.user.image }),
          id: reply.author.id,
        },
      },
    };
  },
  createDigested: async ({ replyId }, eventIdx) => {
    log.debug({ replyId, eventIdx }, "Creating digested post reply notification");

    const { result: post } = await db.teamMessageBoardPost.findFirstOrThrow({
      where: {
        comments: {
          some: {
            id: replyId,
          },
        },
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

    const postTitleMarkdown = convertToMarkdown(post.title as JSONContent, "title");
    const postTitleUnmarked = removeMarkdown(postTitleMarkdown);
    const postContentMarkdown = convertToMarkdown(post.content as JSONContent, "posts");

    const { result: allReplies } = await db.teamMessageBoardPostComment.findMany({
      where: {
        postId: post.id,
        id: { in: eventIdx },
      },
      include: {
        author: {
          include: {
            user: true,
          },
        },
      },
    });

    log.debug({ allReplies }, "Found all replies");

    const repliesCleanedUp = allReplies.map(
      ({
        author: {
          id,
          user: { firstName, image },
        },
        content,
      }) => ({
        author: { firstName: firstName!, image, id },
        content: removeMarkdown(convertToMarkdown(content as JSONContent, "comments")),
      })
    );

    log.debug({ repliesCleanedUp }, "Replies cleaned up");

    const model = getModel(Resource.AI_SUMMARY_MODEL.value, {
      orgId: post.team.orgId,
      teamId: post.team.id,
      userId: post.author.id,
      properties: {
        action: "create_post_reply_summary",
      },
    });

    const { text: summary } = await generateText({
      model,
      prompt: createPostReplySummaryPrompt({
        postAuthorFirstName: post.author.user.firstName!,
        postTitle: postTitleMarkdown,
        postContent: postContentMarkdown,
        teamName: post.team.name,
        replies: repliesCleanedUp.map(({ author, content }) => ({
          authorFirstName: author.firstName!,
          content,
        })),
      }),
    });

    const heading = generateHeading(repliesCleanedUp.map(({ author }) => author));

    return {
      subject: `${heading} replied to "${postTitleUnmarked}".`,
      body: summary,
      tags: ["circles", "posts"],
      redirectUrl: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}`,
      data: {
        circleId: post.team.id,
        workflow: "new-post-reply",
        workflowVariant: "multiple",
        tags: ["circles", "posts"],
        postId: post.id,
        replyAuthor: repliesCleanedUp
          .map(({ author }) => ({
            firstName: author.firstName!,
            avatar: getFile({ key: author.image }),
            id: author.id,
          }))
          .filter((author, index, self) => self.findIndex((t) => t.id === author.id) === index),
      },
    };
  },
});
