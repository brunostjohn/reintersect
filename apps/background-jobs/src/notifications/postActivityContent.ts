import type { JSONContent } from "@tiptap/core";
import type { NotificationEpisodeState } from "#lib/notifications/notificationEpisode";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { actorIdentity, appUrl } from "@reintersect/effect/utils";
import {
  conversationTitleMarkdown,
  convertToMarkdown,
  convertToPlainText,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import {
  conversationTitleParts,
  notificationText,
  text,
} from "#lib/notifications/notificationText";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { generateHeading, summarizeReplies } from "#notifications/postActivitySummary";
import { filterPostActivityDigestEvents } from "#notifications/postDigestEvents";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";
import { NotificationKeys } from "#notifications/utils";
import { documentVoiceMemoHeadlines } from "#voiceMemos/headlines";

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
  firstParentReplyId: string | null;
  firstReplyId: string;
  postId: string;
  postTitle?: string;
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
        author: { select: ACTOR_IDENTITY_SELECT },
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
    where: { ...PUBLISHED_COMMENT, id: { in: replyIds }, postId },
    include: { author: { select: ACTOR_IDENTITY_SELECT } },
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
    Option.map(() => ({ post, replies: orderedReplies })),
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
    firstParentReplyId,
    firstReplyId,
    postId,
    postTitle,
    throughActivityId,
  }: CreatePostActivityContentOptions) {
    const digest = pipe(yield* loadPostActivityDigest({ eventIds, postId }), Option.getOrUndefined);
    if (!digest) return;

    const { post, replies: activityReplies } = digest;
    const currentTitle = yield* conversationTitleParts(post);
    const notificationPostTitle = postTitle?.trim() || currentTitle.plain;
    const titlePart =
      notificationPostTitle === currentTitle.plain
        ? currentTitle.part
        : text(notificationPostTitle);
    const voiceMemos = yield* documentVoiceMemoHeadlines({
      organizationId: post.team.orgId,
      documents: [
        post.content as JSONContent,
        ...Array.map(activityReplies, ({ content }) => content as JSONContent),
      ],
    });
    const replies = yield* pipe(
      activityReplies,
      Array.map((reply) =>
        Effect.gen(function* () {
          const author = actorIdentity(reply.author);

          return {
            author: {
              avatar: author.avatar,
              firstName: author.firstName,
              id: author.id,
              imageTransformedAt: reply.author.member?.user.imageTransformedAt ?? null,
              kind: author.kind,
            },
            content: yield* convertToPlainText("comments", reply.content as JSONContent, {
              voiceMemos,
            }),
          };
        }),
      ),
      Effect.all,
    );
    const titleMarkdown = yield* conversationTitleMarkdown(post);
    const contentMarkdown = yield* convertToMarkdown("posts", post.content as JSONContent, {
      voiceMemos,
    });
    const deterministicBody = replies
      .map(({ author, content }) => `${author.firstName}: ${content}`)
      .join("; ");
    const notificationBody = yield* summarizeReplies({
      post,
      replies,
      titleMarkdown,
      contentMarkdown,
    }).pipe(
      withDiscordContentPrivacy([post.id]),
      Effect.catchAll(() =>
        Effect.logWarning("Failed to summarize post activity notification", { postId }).pipe(
          Effect.as(deterministicBody),
        ),
      ),
    );
    const replyAuthors = yield* resolveReplyNotificationAuthors(
      pipe(
        replies,
        Array.map(({ author }) => author),
      ),
    );
    const heading = generateHeading(replyAuthors);
    const replyCount = activityReplies.length;
    const threadCount = pipe(
      activityReplies,
      Array.map((reply) => reply.repliesToId ?? reply.id),
      HashSet.fromIterable,
      HashSet.size,
    );
    const threadScope = threadCount === 1 ? "" : ` across ${threadCount} threads`;
    const subjectLead =
      replyCount === 1 ? `${heading} replied to "` : `${replyCount} new replies${threadScope} in "`;
    const subject = yield* notificationText([text(subjectLead), titlePart, text('".')], {
      type: "title",
    });

    return {
      subject: subject.plain,
      richSubject: subject.rich,
      body: notificationBody,
      avatar: replyAuthors[0]?.avatar,
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: firstParentReplyId,
        postId,
        replyId: firstReplyId,
        teamSlug: post.team.slug,
      }),
      tags: ["circles", "posts"],
      deleteKeys: [
        NotificationKeys.team(post.team.id),
        NotificationKeys.post(postId),
        ...(firstParentReplyId ? [NotificationKeys.reply(firstParentReplyId)] : []),
        NotificationKeys.reply(firstReplyId),
      ],
      readKeys: [NotificationKeys.post(postId)],
      data: {
        workflow: "new-post-activity",
        workflowVariant: replyCount === 1 ? "single" : "multiple",
        browserTag: `new-post-activity:${postId}`,
        browserRenotify: true,
        circleId: post.team.id,
        postId,
        postTitle: notificationPostTitle,
        replyCount,
        threadCount,
        firstActivityId,
        throughActivityId,
        firstReplyId,
        firstParentReplyId,
        replyAuthors,
      },
    };
  },
);
