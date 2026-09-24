import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Duration, Effect, pipe, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { filterPostReplyDigestEvents } from "#notifications/postDigestEvents";
import {
  filterPostDigestAlertRecipients,
  resolvePostReplyRecipients,
} from "#notifications/postNotificationRecipients";
import { generateHeading, summarizeReplies } from "#notifications/postReply.utils";
import { scheduleReplyRelevance } from "#notifications/relevance";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";
import { NotificationKeys } from "#notifications/utils";

export const PostReplyNotification = createNotification({
  id: "new-post-reply",
  payload: Schema.Struct({
    excludedMemberIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
    replyId: Schema.String,
  }),
  digest: Duration.minutes(5),
  afterCreate: Effect.fn("PostReplyNotification.afterCreate")(function* (rows, _payload, eventIds) {
    yield* scheduleReplyRelevance({
      notificationIds: Array.map(rows, ({ id }) => id),
      replyIds: eventIds,
    });
  }),
  membersToNotify: (payload, { actorId }) => resolvePostReplyRecipients({ ...payload, actorId }),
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
  filterDigestedEvents: (memberId, _payload, eventIds) =>
    filterPostReplyDigestEvents({ eventIds, memberId }),
  filterAlertRecipients: (memberIds: string[], _payload: unknown, eventIds: string[]) =>
    filterPostDigestAlertRecipients({ eventIds, memberIds }),
  createFirst: Effect.fn("PostReplyNotification.createFirst")(function* ({ replyId }) {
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

    const postTitleUnmarked = yield* convertToPlainText("title", reply.post.title as JSONContent);
    const replyContentUnmarked = yield* convertToPlainText(
      "comments",
      reply.content as JSONContent,
    );

    return {
      subject: `${reply.author.user.firstName} replied to "${postTitleUnmarked}".`,
      body: `${reply.author.user.firstName}: ${replyContentUnmarked}`,
      avatar: yield* getFileIfKey({ key: reply.author.user.image }),
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        postId: reply.post.id,
        replyId,
        teamSlug: reply.post.team.slug,
      }),
      tags: ["circles", "posts"],
      deleteKeys: [
        NotificationKeys.team(reply.post.team.id),
        NotificationKeys.post(reply.post.id),
        NotificationKeys.reply(replyId),
      ],
      readKeys: [NotificationKeys.post(reply.post.id)],
      data: {
        circleId: reply.post.team.id,
        workflow: "new-post-reply",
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
    { replyId },
    eventIdx,
  ) {
    const db = yield* PrismaService;

    yield* Effect.logDebug({ replyId, eventIdx }, "Creating digested post reply notification");

    const allReplies = yield* db.teamMessageBoardPostComment.findMany({
      where: {
        id: { in: eventIdx },
        repliesToId: null,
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

    const post = yield* db.teamMessageBoardPost.findUnique({
      where: { id: firstUnreadReply.postId },
      include: {
        team: true,
        author: {
          include: {
            user: true,
          },
        },
      },
    });
    if (!post) return;

    const postTitleMarkdown = yield* convertToMarkdown("title", post.title as JSONContent);
    const postTitleUnmarked = yield* convertToPlainText("title", post.title as JSONContent);
    const postContentMarkdown = yield* convertToMarkdown("posts", post.content as JSONContent);

    yield* Effect.logDebug({ replyCount: allReplies.length }, "Found all replies");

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
            content: yield* convertToPlainText("comments", reply.content as JSONContent),
          };
        }),
      ),
      Effect.all,
    );

    yield* Effect.logDebug({ replyCount: repliesCleanedUp.length }, "Replies cleaned up");

    const summary = yield* summarizeReplies({
      post,
      replies: repliesCleanedUp,
      titleMarkdown: postTitleMarkdown,
      contentMarkdown: postContentMarkdown,
    });

    const replyAuthors = yield* resolveReplyNotificationAuthors(
      pipe(
        repliesCleanedUp,
        Array.map(({ author }) => author),
      ),
    );
    const heading = generateHeading(replyAuthors);

    return {
      subject: `${heading} replied to "${postTitleUnmarked}".`,
      body: summary,
      avatar: replyAuthors[0]?.avatar,
      tags: ["circles", "posts"],
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        postId: post.id,
        replyId: firstUnreadReply.id,
        teamSlug: post.team.slug,
      }),
      // Can't directly delete by reply here because it's a digested notification
      deleteKeys: [NotificationKeys.team(post.team.id), NotificationKeys.post(post.id)],
      readKeys: [NotificationKeys.post(post.id)],
      data: {
        circleId: post.team.id,
        workflow: "new-post-reply",
        workflowVariant: "multiple",
        tags: ["circles", "posts"],
        postId: post.id,
        replyAuthor: replyAuthors,
      },
    };
  }),
});
