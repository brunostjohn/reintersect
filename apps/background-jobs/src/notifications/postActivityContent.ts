import type { JSONContent } from "@tiptap/core";
import type { NotificationEpisodeState } from "#lib/notifications/notificationEpisode";
import { PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { filterPostActivityDigestEvents } from "#notifications/postDigestEvents";
import { generateHeading, summarizeReplies } from "#notifications/postReply.utils";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";
import { NotificationKeys } from "#notifications/utils";

interface LoadPostActivityDigestOptions {
  eventIds: string[];
  postId: string;
}

interface ResolvePostActivityEpisodeOptions {
  current: NotificationEpisodeState;
  postId: string;
  throughActivityId: string;
}

interface CreatePostActivityContentOptions {
  eventIds: string[];
  firstActivityId: string;
  postId: string;
  throughActivityId: string;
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

export const resolvePostActivityEpisode = Effect.fn("PostActivityNotification.resolveEpisode")(
  function* ({ current, postId, throughActivityId }: ResolvePostActivityEpisodeOptions) {
    const db = yield* PrismaService;
    const episodeEvents = yield* db.teamMessageBoardPostEvent.findMany({
      where: {
        id: { gte: current.firstActivityId, lte: throughActivityId },
        rootPostId: postId,
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    const eligibleEventIds = yield* filterPostActivityDigestEvents({
      eventIds: pipe(
        episodeEvents,
        Array.map(({ id }) => id),
      ),
      memberId: current.memberId,
      postId,
    });
    if (
      !pipe(
        eligibleEventIds,
        Array.some((eventId) => eventId > current.throughActivityId),
      )
    ) {
      return;
    }

    return {
      eventIds: eligibleEventIds,
      firstActivityId: current.firstActivityId,
      throughActivityId,
    };
  },
);

export const createPostActivityContent = Effect.fn("PostActivityNotification.createContent")(
  function* ({
    eventIds,
    firstActivityId,
    postId,
    throughActivityId,
  }: CreatePostActivityContentOptions) {
    const digest = pipe(yield* loadPostActivityDigest({ eventIds, postId }), Option.getOrUndefined);
    if (!digest) return;

    const { firstReply, post, replies: activityReplies } = digest;
    const postTitle = yield* convertToPlainText("title", post.title as JSONContent);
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
    const titleMarkdown = yield* convertToMarkdown("title", post.title as JSONContent);
    const contentMarkdown = yield* convertToMarkdown("posts", post.content as JSONContent);
    const notificationBody = yield* summarizeReplies({
      post,
      replies,
      titleMarkdown,
      contentMarkdown,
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
      body: notificationBody,
      avatar: replyAuthors[0]?.avatar,
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: firstReply.repliesToId,
        postId,
        replyId: firstReply.id,
        teamSlug: post.team.slug,
      }),
      tags: ["circles", "posts"],
      deleteKeys: [
        NotificationKeys.team(post.team.id),
        NotificationKeys.post(postId),
        ...(firstReply.repliesToId ? [NotificationKeys.reply(firstReply.repliesToId)] : []),
        NotificationKeys.reply(firstReply.id),
      ],
      readKeys: [NotificationKeys.post(postId)],
      data: {
        workflow: "new-post-activity",
        workflowVariant: activityReplies.length === 1 ? "single" : "multiple",
        browserTag: `new-post-activity:${postId}`,
        browserRenotify: true,
        circleId: post.team.id,
        postId,
        replyCount: activityReplies.length,
        threadCount,
        firstActivityId,
        throughActivityId,
        firstReplyId: firstReply.id,
        firstParentReplyId: firstReply.repliesToId,
        replyAuthors,
      },
    };
  },
);
