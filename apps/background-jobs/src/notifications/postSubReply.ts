import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, assert } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Duration, Effect, pipe, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { filterPostSubReplyDigestEvents } from "#notifications/postDigestEvents";
import {
  filterPostDigestAlertRecipients,
  resolvePostSubReplyRecipients,
} from "#notifications/postNotificationRecipients";
import { generateHeading } from "#notifications/postReply.utils";
import { summarizeSubReplies } from "#notifications/postSubReply.utils";
import { scheduleReplyRelevance } from "#notifications/relevance";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";
import { NotificationKeys } from "#notifications/utils";

export const PostSubReplyNotification = createNotification({
  id: "new-post-subreply",
  payload: Schema.Struct({
    excludedMemberIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
    replyId: Schema.String,
    repliesToId: Schema.String,
  }),
  digest: Duration.minutes(5),
  afterCreate: Effect.fn("PostSubReplyNotification.afterCreate")(
    function* (rows, _payload, eventIds) {
      yield* scheduleReplyRelevance({
        notificationIds: Array.map(rows, ({ id }) => id),
        replyIds: eventIds,
      });
    },
  ),
  membersToNotify: (payload, { actorId }) => resolvePostSubReplyRecipients({ ...payload, actorId }),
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
  filterDigestedEvents: (memberId, { repliesToId }, eventIds) =>
    filterPostSubReplyDigestEvents({ eventIds, memberId, repliesToId }),
  filterAlertRecipients: (memberIds: string[], _payload: unknown, eventIds: string[]) =>
    filterPostDigestAlertRecipients({ eventIds, memberIds }),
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

    const postTitleUnmarked = yield* convertToPlainText("title", reply.post.title as JSONContent);
    const replyContentUnmarked = yield* convertToPlainText(
      "comments",
      reply.content as JSONContent,
    );

    return {
      subject: `${reply.author.user.firstName} replied to your comment on "${postTitleUnmarked}".`,
      body: replyContentUnmarked,
      avatar: yield* getFileIfKey({ key: reply.author.user.image }),
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: reply.repliesToId,
        postId: reply.post.id,
        replyId,
        teamSlug: reply.post.team.slug,
      }),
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

    yield* Effect.logDebug({ repliesToId, eventIdx }, "Creating digested post reply notification");

    const allReplies = yield* db.teamMessageBoardPostComment.findMany({
      where: {
        id: { in: eventIdx },
        repliesToId,
      },
      include: {
        author: {
          include: {
            user: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    const [firstUnreadReply] = allReplies;
    if (!firstUnreadReply) return;

    const initialReply = yield* db.teamMessageBoardPostComment.findFirst({
      where: {
        id: repliesToId,
        postId: firstUnreadReply.postId,
        repliesToId: null,
      },
      include: {
        author: {
          include: {
            user: true,
          },
        },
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
      },
    });
    if (!initialReply) return;

    const { post } = initialReply;
    const postTitleMarkdown = yield* convertToMarkdown("title", post.title as JSONContent);
    const initialReplyMarkdown = yield* convertToMarkdown(
      "comments",
      initialReply.content as JSONContent,
    );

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
            content: yield* convertToPlainText("comments", reply.content as JSONContent),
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

    const replyAuthors = yield* resolveReplyNotificationAuthors(
      pipe(
        repliesCleanedUp,
        Array.map(({ author }) => author),
      ),
    );
    const heading = generateHeading(replyAuthors);

    return {
      subject: `${heading} replied to your comment.`,
      body: summary,
      avatar: replyAuthors[0]?.avatar,
      tags: ["circles", "posts"],
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: repliesToId,
        postId: post.id,
        replyId: firstUnreadReply.id,
        teamSlug: post.team.slug,
      }),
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
        replyAuthor: replyAuthors,
      },
    };
  }),
});
