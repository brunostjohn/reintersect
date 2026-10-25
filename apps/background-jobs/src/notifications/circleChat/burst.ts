import type { JSONContent } from "@tiptap/core";
import type { ScheduleChatBurstNotificationsOptions } from "#notifications/circleChat/types";
import { PrismaService } from "@reintersect/database";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, Option, pipe } from "effect";
import { MAX_MENTION_RECIPIENTS } from "#exports/mentionNotifications";
import { Notifications } from "#exports/services/notifications";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { loadChatNotificationCircle } from "#notifications/circleChat/circle";
import { markPostUnreadActivity } from "#notifications/postUnreadActivity";

const BURST_SCHEDULING_CONCURRENCY = 5;

interface BurstMessage {
  readonly id: string;
  readonly authorId: string;
  readonly content: unknown;
  readonly repliesToId: string | null;
  readonly replyToMessage: { readonly author: { readonly memberId: string | null } } | null;
}

const alreadyNotifiedMemberIds = ({
  authorId,
  content,
  replyToMessage,
}: Pick<BurstMessage, "authorId" | "content" | "replyToMessage">) =>
  Array.dedupe([
    ...Array.take(getMentionedPersonIds(content as JSONContent), MAX_MENTION_RECIPIENTS),
    ...pipe(
      Option.fromNullable(replyToMessage?.author.memberId),
      Option.filter((memberId) => memberId !== authorId),
      Option.toArray,
    ),
  ]);

const scheduleBurst = Effect.fn("circleChat.notifications.scheduleBurst")(function* (
  message: BurstMessage,
) {
  const notify = yield* Notifications;

  const excludedMemberIds = alreadyNotifiedMemberIds(message);
  const activity = yield* markPostUnreadActivity({
    actorId: message.authorId,
    commentId: message.id,
    mentionedMemberIds: excludedMemberIds,
  });

  yield* Effect.transposeMapOption(activity, ({ eventId, postId, teamId }) =>
    notify("new-post-activity", {
      payload: {
        eventId,
        excludedMemberIds,
        postId,
        repliesToId: message.repliesToId,
        replyId: message.id,
        teamId,
      },
      actorId: message.authorId,
      idempotencyKey: message.id,
    }),
  );
});

export const scheduleChatBurstNotifications = Effect.fn("circleChat.notifications.scheduleBursts")(
  function* ({ teamId, messageIds }: ScheduleChatBurstNotificationsOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(messageIds)) return;

    const circle = yield* loadChatNotificationCircle(teamId);

    if (Option.isNone(circle)) return;

    const messages = yield* db.teamMessageBoardPostComment.findMany({
      where: {
        ...PUBLISHED_COMMENT,
        id: { in: Array.dedupe(messageIds) },
        teamId,
        filing: "machine",
        postId: { not: null },
      },
      select: {
        id: true,
        authorId: true,
        content: true,
        repliesToId: true,
        replyToMessage: { select: { author: { select: { memberId: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });

    yield* Effect.forEach(messages, scheduleBurst, {
      concurrency: BURST_SCHEDULING_CONCURRENCY,
      discard: true,
    });
  },
);
