import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, objectIf } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Array, Config, Effect, pipe, Schema } from "effect";
import { generateText, getModel } from "@/ai";
import { createNotification } from "@/lib/notifications";
import { createPostReplySummaryPrompt } from "@/notifications/postReply.prompt";
import { generateHeading } from "@/notifications/postReply.utils";
import {
  CreatePostDeleteKey,
  CreateReplyDeleteKey,
  CreateTeamDeleteKey,
} from "@/notifications/utils";

export const PostReplyNotification = createNotification({
  id: "new-post-reply",
  payload: Schema.Struct({
    replyId: Schema.String,
  }),
  digest: {
    key: "post-reply",
    amount: 5,
    unit: "minutes",
  },
  membersToNotify: Effect.fn("PostReplyNotification.membersToNotify")(function* (
    { replyId },
    { actorId },
  ) {
    const db = yield* PrismaService;

    const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
      where: {
        post: {
          comments: {
            some: {
              id: replyId,
            },
          },
        },
        receiveNotifications: true,
        teamMember: {
          member: {
            deactivated: false,
          },
          disabled: false,
          ...objectIf(!!actorId, {
            memberId: {
              not: actorId,
            },
          }),
        },
      },
      include: {
        teamMember: true,
      },
    });

    return subscribers.map(({ teamMember: { memberId } }) => memberId);
  }),
  extractId: Effect.fn("PostReplyNotification.extractId")(function* ({ replyId }) {
    return yield* Effect.succeed(replyId);
  }),
  extractGroupId: Effect.fn("PostReplyNotification.extractGroupId")(function* ({ replyId }) {
    const db = yield* PrismaService;

    const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: {
        id: replyId,
      },
      include: {
        post: true,
      },
    });

    return reply.post.id;
  }),
  filterDigestedRecipient: Effect.fn("PostReplyNotification.filterDigestedRecipient")(function* (
    memberId,
    { replyId },
  ) {
    const db = yield* PrismaService;
    const member = yield* db.member.findUnique({
      where: { id: memberId, deactivated: false },
    });

    if (!member) return false;

    const reply = yield* db.teamMessageBoardPostComment.findUnique({
      where: {
        id: replyId,
      },
      select: { post: { select: { teamId: true } } },
    });

    if (!reply) return false;

    const teamMember = yield* db.teamMember.findFirst({
      where: {
        teamId: reply.post.teamId,
        memberId,
        disabled: false,
      },
    });

    return !!teamMember;
  }),
  createFirst: Effect.fn("PostReplyNotification.createFirst")(function* ({ replyId }) {
    const db = yield* PrismaService;
    const { getFile } = yield* S3Service;

    const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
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

    const postTitleUnmarked = yield* convertToText("title", reply.post.title as JSONContent);
    const replyContentUnmarked = yield* convertToText("comments", reply.content as JSONContent);

    return {
      subject: `${reply.author.user.firstName} replied to "${postTitleUnmarked}".`,
      body: `${reply.author.user.firstName}: ${replyContentUnmarked}`,
      avatar: yield* getFile({ key: reply.author.user.image }),
      redirectUrl: `${appUrl}/circles/${reply.post.team.slug}/conversation/${reply.post.id}#${replyId}`,
      tags: ["circles", "posts"],
      deleteKeys: [
        CreateTeamDeleteKey(reply.post.team.id),
        CreatePostDeleteKey(reply.post.id),
        CreateReplyDeleteKey(replyId),
      ],
      data: {
        circleId: reply.post.team.id,
        workflow: "new-post-reply",
        workflowVariant: "single",
        tags: ["circles", "posts"],
        postId: reply.post.id,
        replyAuthor: {
          firstName: reply.author.user.firstName,
          lastName: reply.author.user.lastName,
          avatar: yield* getFile({ key: reply.author.user.image }),
          id: reply.author.id,
        },
      },
    };
  }),
  createDigested: Effect.fn("PostReplyNotification.createDigested")(function* (
    { replyId },
    eventIdx,
  ) {
    const db = yield* PrismaService;
    const { getFile } = yield* S3Service;

    yield* Effect.logDebug({ replyId, eventIdx }, "Creating digested post reply notification");

    const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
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

    const postTitleMarkdown = yield* convertToMarkdown("title", post.title as JSONContent);
    const postTitleUnmarked = yield* convertToText("title", post.title as JSONContent);
    const postContentMarkdown = yield* convertToMarkdown("posts", post.content as JSONContent);

    const allReplies = yield* db.teamMessageBoardPostComment.findMany({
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

    yield* Effect.logDebug({ allReplies }, "Found all replies");

    const repliesCleanedUp = yield* pipe(
      allReplies,
      Array.map((reply) =>
        Effect.gen(function* () {
          return {
            author: {
              firstName: reply.author.user.firstName!,
              image: reply.author.user.image,
              id: reply.author.id,
            },
            content: yield* convertToText("comments", reply.content as JSONContent),
          };
        }),
      ),
      Effect.all,
    );

    yield* Effect.logDebug({ repliesCleanedUp }, "Replies cleaned up");

    const summaryModel = yield* Config.string("AI_SUMMARY_MODEL");
    const model = getModel(summaryModel, {
      orgId: post.team.orgId,
      teamId: post.team.id,
      userId: post.author.id,
      properties: {
        action: "create_post_reply_summary",
      },
    });

    const { text: summary } = yield* generateText({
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
      experimental_telemetry: {
        isEnabled: true,
        functionId: "post-reply.summary",
        recordInputs: true,
        recordOutputs: true,
      },
    });

    const heading = generateHeading(repliesCleanedUp.map(({ author }) => author));

    return {
      subject: `${heading} replied to "${postTitleUnmarked}".`,
      body: summary,
      tags: ["circles", "posts"],
      redirectUrl: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}`,
      // Can't directly delete by reply here because it's a digested notification
      deleteKeys: [CreateTeamDeleteKey(post.team.id), CreatePostDeleteKey(post.id)],
      data: {
        circleId: post.team.id,
        workflow: "new-post-reply",
        workflowVariant: "multiple",
        tags: ["circles", "posts"],
        postId: post.id,
        replyAuthor: yield* pipe(
          repliesCleanedUp,
          Array.map(
            Effect.fn(function* ({ author }) {
              return {
                firstName: author.firstName!,
                avatar: yield* getFile({ key: author.image }),
                id: author.id,
              };
            }),
          ),
          Effect.all,
          Effect.andThen((self) =>
            Array.filter(
              self,
              (author, index) => self.findIndex((t) => t.id === author.id) === index,
            ),
          ),
        ),
      },
    };
  }),
});
