import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeys } from "@reintersect/effect/schema";
import { builder } from "@reintersect/zero";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";

const CHAT_MESSAGE_NOTIFICATION_TYPES = ["person-mentioned-in-comment", "chat-inline-reply"];

const LOOP_DIGEST_NOTIFICATION_TYPE = "conversation-loop-changes";

const CHAT_MESSAGE_KEY_PREFIX = NotificationKeys.chatMessage("");

const chatMessageIdOf = (readKeys: ReadonlyArray<string>) =>
  pipe(
    Array.findFirst(readKeys, (key) => key.startsWith(CHAT_MESSAGE_KEY_PREFIX)),
    Option.map((key) => key.slice(CHAT_MESSAGE_KEY_PREFIX.length)),
  );

interface MarkChatNotificationsReadOptions {
  readonly memberId: string;
  readonly teamId: string;
  readonly readEntryId: string;
  readonly caughtUp: boolean;
}

export const markChatNotificationsReadThrough = Effect.fn(
  "circleChat.markChatNotificationsReadThrough",
)(function* ({ memberId, teamId, readEntryId, caughtUp }: MarkChatNotificationsReadOptions) {
  const tx = yield* TransactionService;

  const readAt = yield* Clock.currentTimeMillis;
  const teamKey = NotificationKeys.team(teamId);
  const unread = yield* tx.run(
    builder.notification
      .where("memberId", "=", memberId)
      .where("isRead", "=", false)
      .where("isArchived", "=", false)
      .where("isSnoozed", "=", false)
      .where("notificationType", "IN", [
        ...CHAT_MESSAGE_NOTIFICATION_TYPES,
        ...(caughtUp ? [LOOP_DIGEST_NOTIFICATION_TYPE] : []),
      ]),
  );
  const inCircle = Array.filter(unread, ({ deleteKeys }) => deleteKeys.includes(teamKey));
  const messageIds = Array.filterMap(inCircle, ({ readKeys }) => chatMessageIdOf(readKeys));
  const readEntries = yield* Effect.transposeMapOption(
    Option.liftPredicate(messageIds, Array.isNonEmptyReadonlyArray),
    (ids) =>
      tx.run(
        builder.circleStreamEntry
          .where("teamId", "=", teamId)
          .where("id", "<=", readEntryId)
          .where("messageId", "IN", [...ids]),
      ),
  );
  const readMessageIds = HashSet.fromIterable(
    Array.filterMap(Array.flatten(Option.toArray(readEntries)), ({ messageId }) =>
      Option.fromNullable(messageId),
    ),
  );
  const read = pipe(
    inCircle,
    Array.filter(({ notificationType, readKeys }) =>
      notificationType === LOOP_DIGEST_NOTIFICATION_TYPE
        ? readKeys.includes(teamKey)
        : Option.exists(chatMessageIdOf(readKeys), (id) => HashSet.has(readMessageIds, id)),
    ),
    Array.map(({ id }) => ({ id, isRead: true, readAt, activeEpisodeGroupId: null })),
  );

  yield* tx.mutate.notification
    .updateMany(read)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(read)));

  return Array.map(read, ({ id }) => id);
});
