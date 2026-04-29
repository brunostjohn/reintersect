import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "@/zero/builder";
import { NotAllowedException } from "@/zero/effect/errors";

interface IncrementUnreadCountOptions {
  fromMemberId: string;
  toMemberId: string;
}

export const incrementUnreadCount = Effect.fn("message.incrementUnreadCount.client")(function* ({
  fromMemberId,
  toMemberId,
}: IncrementUnreadCountOptions) {
  const tx = yield* TransactionService;

  const conversationMaybe = yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", toMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(conversationMaybe, {
    onSome: (conversation) =>
      tx.mutate.memberChatConversation.update({
        id: conversation.id,
        unreadCount: conversation.unreadCount + 1,
      }),
    onNone: () =>
      tx.mutate.memberChatConversation.insert({
        id: createId(),
        fromMemberId: fromMemberId,
        toMemberId: toMemberId,
        unreadCount: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
  });
});

interface ClearUnreadCountOptions {
  fromMemberId: string;
  toMemberId: string;
}

export const clearUnreadCount = Effect.fn("message.clearUnreadCount.client")(function* ({
  fromMemberId,
  toMemberId,
}: ClearUnreadCountOptions) {
  const tx = yield* TransactionService;
  const conversation = yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", toMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(conversation, {
    onSome: (conversation) =>
      tx.mutate.memberChatConversation.update({
        id: conversation.id,
        unreadCount: 0,
      }),
    onNone: () => Effect.succeed(void 0),
  });
});

interface DecrementUnreadCountOptions {
  fromMemberId: string;
  toMemberId: string;
  messageCreatedAt: number;
}

export const decrementUnreadCount = Effect.fn("message.decrementUnreadCount.client")(function* ({
  fromMemberId,
  toMemberId,
  messageCreatedAt,
}: DecrementUnreadCountOptions) {
  const tx = yield* TransactionService;

  const conversationMaybe = yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", toMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(conversationMaybe, {
    onSome: (conv) => {
      if (conv.unreadCount <= 0) return Effect.succeed(void 0);

      if (!conv.lastReadMessageId) {
        return tx.mutate.memberChatConversation.update({
          id: conv.id,
          unreadCount: Math.max(0, conv.unreadCount - 1),
        });
      }

      const lastReadId = conv.lastReadMessageId;
      return Effect.gen(function* () {
        const lastReadMessage = yield* tx
          .run(builder.memberChatMessage.where("id", "=", lastReadId).one())
          .pipe(Effect.map(Option.fromNullable));

        yield* Option.match(lastReadMessage, {
          onSome: (lastRead) => {
            if (messageCreatedAt > lastRead.createdAt) {
              return tx.mutate.memberChatConversation.update({
                id: conv.id,
                unreadCount: Math.max(0, conv.unreadCount - 1),
              });
            }
            return Effect.succeed(void 0);
          },
          onNone: () =>
            tx.mutate.memberChatConversation.update({
              id: conv.id,
              unreadCount: Math.max(0, conv.unreadCount - 1),
            }),
        });
      });
    },
    onNone: () => Effect.succeed(void 0),
  });
});

export const assertMessageOwnership = Effect.fn("message.assertOwnership.client")(function* (
  messageId: string,
  memberId: string,
) {
  const tx = yield* TransactionService;

  const message = yield* tx
    .run(builder.memberChatMessage.where("id", "=", messageId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (message.fromMemberId !== memberId) {
    return yield* Effect.fail(
      new NotAllowedException({ message: "You can only modify your own messages" }),
    );
  }

  return message;
});
