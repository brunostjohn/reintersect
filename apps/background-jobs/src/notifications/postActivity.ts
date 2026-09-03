import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Duration, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import { filterPostActivityDigestEvents } from "#notifications/postDigestEvents";
import { resolvePostActivityRecipients } from "#notifications/postNotificationRecipients";
import { generateHeading, summarizeReplies } from "#notifications/postReply.utils";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";
import { NotificationKeys } from "#notifications/utils";

interface LoadPostActivityDigestOptions {
  eventIds: string[];
  postId: string;
}

const loadPostActivityDigest = Effect.fn("PostActivityNotification.loadDigest")(function* ({
  eventIds,
  postId,
}: LoadPostActivityDigestOptions) {
  const db = yield* PrismaService;

  const [post, events] = yield* Effect.all([
    db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      include: {
        author: { include: { user: true } },
        team: true,
      },
    }),
    db.teamMessageBoardPostEvent.findMany({
      where: { id: { in: eventIds }, rootPostId: postId },
      select: { id: true, replyId: true },
      orderBy: { id: "asc" },
    }),
  ]);
  const replyIds = pipe(
    events,
    Array.filterMap(({ replyId }) => Option.fromNullable(replyId)),
  );
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: { id: { in: replyIds }, postId },
    include: { author: { include: { user: true } } },
  });
  const repliesById = pipe(
    replies,
    Array.map((reply) => [reply.id, reply] as const),
    HashMap.fromIterable,
  );
  const orderedReplies = pipe(
    replyIds,
    Array.filterMap((replyId) => HashMap.get(repliesById, replyId)),
  );

  return pipe(
    Array.head(orderedReplies),
    Option.map((firstReply) => ({ firstReply, post, replies: orderedReplies })),
  );
});

export const PostActivityNotification = createNotification({
  id: "new-post-activity",
  payload: Schema.Struct({
    eventId: Schema.String,
    excludedMemberIds: Schema.Array(Schema.String),
    postId: Schema.String,
    repliesToId: Schema.NullOr(Schema.String),
    replyId: Schema.String,
    teamId: Schema.String,
  }),
  digest: Duration.minutes(5),
  membersToNotify: (payload, { actorId }) => resolvePostActivityRecipients({ ...payload, actorId }),
  extractId: ({ eventId }) => Effect.succeed(eventId),
  extractGroupId: ({ postId }) => Effect.succeed(postId),
  filterDigestedEvents: (memberId, { postId }, eventIds) =>
    filterPostActivityDigestEvents({ eventIds, memberId, postId }),
  filterAlertRecipients: (memberIds: string[], { teamId }: { teamId: string }) =>
    filterCircleNotificationAlertRecipients({ memberIds, teamId }),
  createFirst: Effect.fn("PostActivityNotification.createFirst")(function* ({ postId, replyId }) {
    const db = yield* PrismaService;

    const reply = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
      where: { id: replyId, postId },
      include: {
        author: { include: { user: true } },
        post: { include: { team: true } },
      },
    });
    const replyAuthorFirstName = reply.author.user.firstName ?? "";
    const postTitle = yield* convertToPlainText("title", reply.post.title as JSONContent);
    const replyContent = yield* convertToPlainText("comments", reply.content as JSONContent);
    const replyAuthors = yield* resolveReplyNotificationAuthors([
      {
        firstName: replyAuthorFirstName,
        id: reply.author.id,
        image: reply.author.user.image,
      },
    ]);

    return {
      subject: `${replyAuthorFirstName} replied to "${postTitle}".`,
      body: replyContent,
      avatar: replyAuthors[0]?.avatar,
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: reply.repliesToId,
        postId,
        replyId,
        teamSlug: reply.post.team.slug,
      }),
      tags: ["circles", "posts"],
      deleteKeys: [
        NotificationKeys.team(reply.post.team.id),
        NotificationKeys.post(postId),
        ...(reply.repliesToId ? [NotificationKeys.reply(reply.repliesToId)] : []),
        NotificationKeys.reply(replyId),
      ],
      readKeys: [NotificationKeys.post(postId)],
      data: {
        workflow: "new-post-activity",
        workflowVariant: "single",
        circleId: reply.post.team.id,
        postId,
        replyCount: 1,
        threadCount: 1,
        firstReplyId: reply.id,
        firstParentReplyId: reply.repliesToId,
        replyAuthors,
      },
    };
  }),
  createDigested: Effect.fn("PostActivityNotification.createDigested")(function* (
    { postId },
    eventIds,
  ) {
    const digest = pipe(yield* loadPostActivityDigest({ eventIds, postId }), Option.getOrUndefined);
    if (!digest) return;

    const { firstReply, post, replies: activityReplies } = digest;
    const postTitleMarkdown = yield* convertToMarkdown("title", post.title as JSONContent);
    const postTitle = yield* convertToPlainText("title", post.title as JSONContent);
    const postContentMarkdown = yield* convertToMarkdown("posts", post.content as JSONContent);
    const replies = yield* pipe(
      activityReplies,
      Array.map((reply) =>
        Effect.gen(function* () {
          return {
            author: {
              firstName: reply.author.user.firstName ?? "",
              id: reply.author.id,
              image: reply.author.user.image,
            },
            content: yield* convertToPlainText("comments", reply.content as JSONContent),
          };
        }),
      ),
      Effect.all,
    );
    const summary = yield* summarizeReplies({
      post,
      replies,
      titleMarkdown: postTitleMarkdown,
      contentMarkdown: postContentMarkdown,
    });
    const replyAuthors = yield* resolveReplyNotificationAuthors(
      pipe(
        replies,
        Array.map(({ author }) => author),
      ),
    );
    const heading = generateHeading(replyAuthors);
    const threadCount = pipe(
      activityReplies,
      Array.map((reply) => reply.repliesToId ?? reply.id),
      HashSet.fromIterable,
      HashSet.size,
    );

    return {
      subject: `${heading} replied to "${postTitle}".`,
      body: summary,
      avatar: replyAuthors[0]?.avatar,
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: firstReply.repliesToId,
        postId,
        replyId: firstReply.id,
        teamSlug: post.team.slug,
      }),
      tags: ["circles", "posts"],
      deleteKeys: [NotificationKeys.team(post.team.id), NotificationKeys.post(postId)],
      readKeys: [NotificationKeys.post(postId)],
      data: {
        workflow: "new-post-activity",
        workflowVariant: activityReplies.length === 1 ? "single" : "multiple",
        circleId: post.team.id,
        postId,
        replyCount: activityReplies.length,
        threadCount,
        firstReplyId: firstReply.id,
        firstParentReplyId: firstReply.repliesToId,
        replyAuthors,
      },
    };
  }),
});
