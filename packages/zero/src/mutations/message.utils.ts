import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { NotAllowedException } from "#effect/errors";
import { isMemberFull, type SessionCtx } from "#helpers/index";

interface DirectMessagePair {
  readonly memberId: string;
  readonly partnerId: string;
}

export const directMessagesBetween = ({ memberId, partnerId }: DirectMessagePair) =>
  builder.memberChatMessage.where(({ or, and, cmp }) =>
    or(
      and(cmp("fromMemberId", "=", memberId), cmp("toMemberId", "=", partnerId)),
      and(cmp("fromMemberId", "=", partnerId), cmp("toMemberId", "=", memberId)),
    ),
  );

export const latestDirectMessageAt = Effect.fn("message.latestDirectMessageAt.client")(function* (
  pair: DirectMessagePair,
) {
  const tx = yield* TransactionService;

  const newest = yield* tx
    .run(directMessagesBetween(pair).orderBy("createdAt", "desc").one())
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(newest, ({ createdAt }) => createdAt);
});

export const afterLatestDirectMessage = (requestedAt: number, latest: Option.Option<number>) =>
  Option.match(latest, {
    onNone: () => requestedAt,
    onSome: (tailTime) => Math.max(requestedAt, tailTime + 1),
  });

interface TouchConversationOptions {
  fromMemberId: string;
  toMemberId: string;
  conversationId: string;
  createdAt: number;
}

export const touchRecipientConversation = Effect.fn("message.touchRecipientConversation.client")(
  function* ({ fromMemberId, toMemberId, conversationId, createdAt }: TouchConversationOptions) {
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
          messageCount: conversation.messageCount + 1,
          eventCount: conversation.eventCount + 1,
        }),
      onNone: () =>
        tx.mutate.memberChatConversation.insert({
          id: conversationId,
          fromMemberId: fromMemberId,
          toMemberId: toMemberId,
          unreadCount: 1,
          messageCount: 1,
          eventCount: 1,
          createdAt,
          updatedAt: createdAt,
        }),
    });
  },
);

export const touchSenderConversation = Effect.fn("message.touchSenderConversation.client")(
  function* ({ fromMemberId, toMemberId, conversationId, createdAt }: TouchConversationOptions) {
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
          unreadCount: 0,
          messageCount: conversation.messageCount + 1,
          eventCount: conversation.eventCount + 1,
        }),
      onNone: () =>
        tx.mutate.memberChatConversation.insert({
          id: conversationId,
          fromMemberId: fromMemberId,
          toMemberId: toMemberId,
          unreadCount: 0,
          messageCount: 1,
          eventCount: 1,
          createdAt,
          updatedAt: createdAt,
        }),
    });
  },
);

interface DecrementConversationCountsOptions {
  fromMemberId: string;
  toMemberId: string;
}

export const decrementConversationCounts = Effect.fn("message.decrementConversationCounts.client")(
  function* ({ fromMemberId, toMemberId }: DecrementConversationCountsOptions) {
    const tx = yield* TransactionService;

    const pairs =
      fromMemberId === toMemberId
        ? [{ fromMemberId, toMemberId }]
        : [
            { fromMemberId, toMemberId },
            { fromMemberId: toMemberId, toMemberId: fromMemberId },
          ];

    for (const pair of pairs) {
      const conversationMaybe = yield* tx
        .run(
          builder.memberChatConversation
            .where("fromMemberId", "=", pair.fromMemberId)
            .where("toMemberId", "=", pair.toMemberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(conversationMaybe, {
        onSome: (conversation) =>
          tx.mutate.memberChatConversation.update({
            id: conversation.id,
            messageCount: Math.max(0, conversation.messageCount - 1),
            eventCount: Math.max(0, conversation.eventCount - 1),
          }),
        onNone: () => Effect.succeed(void 0),
      });
    }
  },
);

interface DecrementUnreadCountOptions {
  messageId: string;
  fromMemberId: string;
  toMemberId: string;
  messageCreatedAt: number;
}

export const decrementUnreadCount = Effect.fn("message.decrementUnreadCount.client")(function* ({
  messageId,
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
      if (conv.lastReadMessageId === messageId) {
        return Effect.gen(function* () {
          const previousReadMessage = yield* tx
            .run(
              builder.memberChatMessage
                .where("fromMemberId", "=", fromMemberId)
                .where("toMemberId", "=", toMemberId)
                .where("id", "!=", messageId)
                .where("createdAt", "<=", messageCreatedAt)
                .orderBy("createdAt", "desc")
                .one(),
            )
            .pipe(Effect.map(Option.fromNullable));

          yield* tx.mutate.memberChatConversation.update({
            id: conv.id,
            lastReadMessageId: Option.match(previousReadMessage, {
              onNone: () => null,
              onSome: ({ id }) => id,
            }),
          });
        });
      }

      if (conv.unreadCount <= 0) return Effect.void;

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
            return Effect.void;
          },
          onNone: () =>
            tx.mutate.memberChatConversation.update({
              id: conv.id,
              unreadCount: Math.max(0, conv.unreadCount - 1),
            }),
        });
      });
    },
    onNone: () => Effect.void,
  });
});

export const assertMessageOwnership = Effect.fn("message.assertOwnership.client")(function* (
  messageId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  const messageQuery = builder.memberChatMessage.where("id", "=", messageId);
  const message = yield* tx.run(messageQuery.one()).pipe(Effect.andThen(Option.fromNullable));

  if (message.fromMemberId !== ctx.memberId) {
    return yield* new NotAllowedException({ message: "You can only modify your own messages" });
  }

  if (message.kind !== "message") {
    return yield* new NotAllowedException({ message: "Call and system rows can't be changed" });
  }

  return yield* tx
    .run(messageQuery.whereExists("fromMember", isMemberFull(ctx)).one())
    .pipe(Effect.andThen(Option.fromNullable));
});
