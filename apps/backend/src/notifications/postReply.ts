import { db } from "@/db";
import { convertToMarkdown } from "@/markdownConvert";
import { appUrl } from "@/utils";
import { workflow } from "@novu/framework/sveltekit";
import { JSONContent } from "@tiptap/core";
import z from "zod";
import removeMarkdown from "remove-markdown";
import { getModel } from "@/ai";
import { Resource } from "sst";
import { createPostReplySummaryPrompt } from "./postReply.prompt";
import { generateText } from "ai";
import { getFile } from "@/fs";

export const generateHeading = (authors: { firstName: string; id: string }[]) => {
  const uniqueAuthors = authors.filter(
    (author, index, self) => self.findIndex((t) => t.id === author.id) === index
  );

  if (uniqueAuthors.length === 1) {
    return uniqueAuthors[0].firstName;
  }

  if (uniqueAuthors.length === 2) {
    return `${uniqueAuthors[0].firstName} and ${uniqueAuthors[1].firstName}`;
  }

  if (uniqueAuthors.length === 3) {
    return `${uniqueAuthors[0].firstName}, ${uniqueAuthors[1].firstName}, and ${uniqueAuthors[2].firstName}`;
  }

  return `${uniqueAuthors[0].firstName}, ${uniqueAuthors[1].firstName}, and ${uniqueAuthors.length - 2} ${uniqueAuthors.length - 2 === 1 ? "other" : "others"}`;
};

export const NEW_POST_REPLY_WORKFLOW_ID = "new-post-reply";
export const createNewPostReplyTopicKey = (orgId: string, teamId: string, postId: string) =>
  `${orgId}::${teamId}::${postId.slice(0, 20)}`;

export const newPostReplyWorkflow = workflow(
  NEW_POST_REPLY_WORKFLOW_ID,
  async ({ step, payload }) => {
    const { events } = await step.digest("collect-replies", async () => ({
      digestKey: payload.postId,
      lookBackWindow: {
        amount: 5,
        unit: "minutes",
      },
      amount: 5,
      unit: "minutes",
    }));

    await step.inApp(
      "notify-single-new-post-reply",
      async () => {
        const [firstEvent] = events ?? [];
        const { circleId, postId, replyId } = (firstEvent?.payload ?? payload) as typeof payload;

        const { result: post } = await db.teamMessageBoardPost.findUnique({
          where: {
            id: postId,
            teamId: circleId,
          },
          include: {
            team: true,
          },
        });

        if (!post) {
          throw new Error("Post not found");
        }

        const { result: reply } = await db.teamMessageBoardPostComment.findUnique({
          where: {
            id: replyId,
            postId,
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

        const postTitleUnmarked = removeMarkdown(
          convertToMarkdown(post.title as JSONContent, "title")
        );
        const replyContentUnmarked = removeMarkdown(
          convertToMarkdown(reply.content as JSONContent, "comments")
        );

        return {
          subject: `${reply.author.user.firstName} replied to "${postTitleUnmarked}".`,
          body: `${reply.author.user.firstName}: ${replyContentUnmarked}`,
          avatar: getFile({ key: reply.author.user.image }),
          redirect: {
            url: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}#${replyId}`,
          },
          data: {
            circleId,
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
        };
      },
      {
        skip: () => events.length > 1,
      }
    );

    await step.inApp(
      "notify-multiple-new-post-replies",
      async () => {
        const { result: post } = await db.teamMessageBoardPost.findUnique({
          where: {
            id: payload.postId,
            teamId: payload.circleId,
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

        if (!post) {
          throw new Error("Post not found");
        }

        const postTitleMarkdown = convertToMarkdown(post.title as JSONContent, "title");
        const postTitleUnmarked = removeMarkdown(postTitleMarkdown);
        const postContentMarkdown = convertToMarkdown(post.content as JSONContent, "posts");

        const { result: allReplies } = await db.teamMessageBoardPostComment.findMany({
          where: {
            postId: post.id,
            id: { in: events.map(({ payload: { replyId } }) => replyId as string) },
          },
          include: {
            author: {
              include: {
                user: true,
              },
            },
          },
        });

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

        const model = getModel(Resource.AI_SUMMARY_MODEL.value, {
          orgId: payload.tenantId,
          teamId: payload.circleId,
          userId: payload.userId,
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
          redirect: {
            url: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}`,
          },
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
      {
        skip: () => events.length <= 1,
      }
    );
  },
  {
    tags: ["circles", "posts"],
    payloadSchema: z.object({
      tenantId: z.string(),
      circleId: z.string(),
      postId: z.string(),
      replyId: z.string(),
      userId: z.string(),
    }),
    name: "New Post Reply",
    description: "Notify user that they have a new post reply",
  }
);
