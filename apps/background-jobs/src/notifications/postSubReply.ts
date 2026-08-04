import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { formatReplyPermalinkHash } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, assert, objectIf } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Array, Duration, Effect, pipe, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { generateHeading } from "#notifications/postReply.utils";
import { summarizeSubReplies } from "#notifications/postSubReply.utils";
import { NotificationKeys } from "#notifications/utils";

export const PostSubReplyNotification = createNotification({
  id: "new-post-subreply",
  payload: Schema.Struct({
    replyId: Schema.String,
    repliesToId: Schema.String,
  }),
  digest: Duration.minutes(5),
  membersToNotify: Effect.fn("PostSubReplyNotification.membersToNotify")(function* (
    { replyId, repliesToId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    yield* Effect.logDebug(
      { replyId, actorId },
      "Finding subscribers for post sub reply notification",
    );
    const subscribers = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
      where: {
        commentId: repliesToId,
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
  extractId: Effect.fn("PostSubReplyNotification.extractId")(function* ({ replyId }) {
    return yield* Effect.succeed(replyId);
  }),
  extractGroupId: Effect.fn("PostSubReplyNotification.extractGroupId")(function* ({
    replyId,
    repliesToId,
  }) {
    const db = yield* PrismaService;

    const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: {
        id: replyId,
      },
      include: {
        post: true,
      },
    });

    return `${reply.post.id}-${repliesToId}`;
  }),
  filterDigestedRecipient: Effect.fn("PostSubReplyNotification.filterDigestedRecipient")(function* (
    memberId,
    { repliesToId },
  ) {
    const db = yield* PrismaService;
    const member = yield* db.member.findUnique({
      where: { id: memberId, deactivated: false },
    });
    if (!member) return false;

    const comment = yield* db.teamMessageBoardPostComment.findUnique({
      where: { id: repliesToId },
      select: { post: { select: { teamId: true } } },
    });
    if (!comment) return false;

    const teamMember = yield* db.teamMember.findFirst({
      where: {
        teamId: comment.post.teamId,
        memberId,
        disabled: false,
      },
    });
    return !!teamMember;
  }),
  createFirst: Effect.fn("PostSubReplyNotification.createFirst")(function* ({ replyId }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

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

    yield* assert(reply.repliesToId, "repliesToId is required");

    const postTitleUnmarked = yield* convertToText("title", reply.post.title as JSONContent);
    const replyContentUnmarked = yield* convertToText("comments", reply.content as JSONContent);

    return {
      subject: `${reply.author.user.firstName} replied to your comment on "${postTitleUnmarked}".`,
      body: replyContentUnmarked,
      avatar: yield* getFileIfKey({ key: reply.author.user.image }),
      redirectUrl: `${appUrl}/circles/${reply.post.team.slug}/conversation/${reply.post.id}${formatReplyPermalinkHash(
        {
          parentReplyId: reply.repliesToId,
          replyId,
        },
      )}`,
      tags: ["circles", "posts"],
      deleteKeys: [
        NotificationKeys.team(reply.post.team.id),
        NotificationKeys.post(reply.post.id),
        NotificationKeys.reply(reply.repliesToId!),
        NotificationKeys.reply(replyId),
      ],
      readKeys: [NotificationKeys.post(reply.post.id)],
      data: {
        circleId: reply.post.team.id,
        workflow: "new-post-subreply",
        workflowVariant: "single",
        tags: ["circles", "posts"],
        postId: reply.post.id,
        replyAuthor: {
          firstName: reply.author.user.firstName,
          lastName: reply.author.user.lastName,
          avatar: yield* getFileIfKey({ key: reply.author.user.image }),
          id: reply.author.id,
        },
      },
    };
  }),
  createDigested: Effect.fn("PostReplyNotification.createDigested")(function* (
    { repliesToId },
    eventIdx,
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    yield* Effect.logDebug({ repliesToId, eventIdx }, "Creating digested post reply notification");

    const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
      where: {
        comments: {
          some: {
            id: repliesToId,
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

    const initialReply = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
      where: {
        postId: post.id,
        id: repliesToId,
      },
      include: {
        author: {
          include: {
            user: true,
          },
        },
      },
    });

    const postTitleMarkdown = yield* convertToMarkdown("title", post.title as JSONContent);
    const initialReplyMarkdown = yield* convertToMarkdown(
      "comments",
      initialReply.content as JSONContent,
    );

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

    yield* Effect.logDebug({ replyCount: allReplies.length }, "Found all replies");

    const repliesCleanedUp = yield* pipe(
      allReplies,
      Array.map((reply) =>
        Effect.gen(function* () {
          return {
            author: {
              firstName: reply.author.user.firstName ?? "",
              image: reply.author.user.image,
              id: reply.author.id,
            },
            content: yield* convertToText("comments", reply.content as JSONContent),
          };
        }),
      ),
      Effect.all,
    );

    yield* Effect.logDebug({ replyCount: repliesCleanedUp.length }, "Replies cleaned up");

    const summary = yield* summarizeSubReplies({
      post,
      replies: repliesCleanedUp,
      replyAuthorFirstName: initialReply.author.user.firstName ?? "",
      postTitleMarkdown: postTitleMarkdown,
      replyContentMarkdown: initialReplyMarkdown,
    });

    const heading = generateHeading(repliesCleanedUp.map(({ author }) => author));

    return {
      subject: `${heading} replied to your comment.`,
      body: summary,
      tags: ["circles", "posts"],
      redirectUrl: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}`,
      // Can't directly delete by sub-reply here because it's a digested notification,
      deleteKeys: [
        NotificationKeys.team(post.team.id),
        NotificationKeys.post(post.id),
        NotificationKeys.reply(repliesToId),
      ],
      readKeys: [NotificationKeys.post(post.id)],
      data: {
        circleId: post.team.id,
        workflow: "new-post-subreply",
        workflowVariant: "multiple",
        tags: ["circles", "posts"],
        postId: post.id,
        replyAuthor: yield* pipe(
          repliesCleanedUp,
          Array.map(
            Effect.fn(function* ({ author }) {
              return {
                firstName: author.firstName ?? "",
                avatar: yield* getFileIfKey({ key: author.image }),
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
