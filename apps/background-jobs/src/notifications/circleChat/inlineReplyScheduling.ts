import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { Notifications } from "#exports/services/notifications";
import { loadChatNotificationCircle } from "./circle";

interface ScheduleChatInlineReplyOptions {
  readonly actorId: string;
  readonly commentId: string;
  readonly mentionedMemberIds: ReadonlyArray<string>;
}

const inlineReplyRecipient = Effect.fn("circleChat.notifications.inlineReplyRecipient")(function* ({
  actorId,
  commentId,
  mentionedMemberIds,
}: ScheduleChatInlineReplyOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: commentId, authorId: actorId, replyToMessageId: { not: null } },
    select: {
      teamId: true,
      triggeredByMemberId: true,
      post: { select: { teamId: true } },
      replyToMessage: { select: { author: { select: { memberId: true } } } },
    },
  });

  return pipe(
    Option.fromNullable(message),
    Option.flatMap(({ teamId, triggeredByMemberId, post, replyToMessage }) => {
      const mentionReaches = (memberId: string) =>
        memberId !== triggeredByMemberId && Array.contains(mentionedMemberIds, memberId);

      return Option.all({
        teamId: Option.orElse(Option.fromNullable(teamId), () => Option.fromNullable(post?.teamId)),
        memberId: pipe(
          Option.fromNullable(replyToMessage?.author.memberId),
          Option.filter((memberId) => memberId !== actorId && !mentionReaches(memberId)),
        ),
      });
    }),
  );
});

export const scheduleChatInlineReply = Effect.fn("circleChat.notifications.scheduleInlineReply")(
  function* (options: ScheduleChatInlineReplyOptions) {
    const notify = yield* Notifications;

    const target = yield* inlineReplyRecipient(options);

    if (Option.isNone(target)) return [];

    const circle = yield* loadChatNotificationCircle(target.value.teamId);

    if (Option.isNone(circle)) return [];

    yield* notify("chat-inline-reply", {
      payload: { messageId: options.commentId, recipientMemberId: target.value.memberId },
      actorId: options.actorId,
      idempotencyKey: `${options.commentId}-${target.value.memberId}`,
    });

    return [target.value.memberId];
  },
);
