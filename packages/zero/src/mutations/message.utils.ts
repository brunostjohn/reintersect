import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { dmStreamKey } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { NotAllowedException } from "#effect/errors";
import { hasName, isMemberFull, type SessionCtx } from "#helpers/index";
import { applyActivityActs } from "#mutations/activityActs";
import { lockConversationPair } from "#mutations/locking";
import { outsidePairMentionIds, scopeDirectMessageMentions } from "#mutations/message.mentions";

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
    .run(
      directMessagesBetween(pair)
        .where("uploadStaged", "=", false)
        .orderBy("createdAt", "desc")
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(newest, ({ createdAt }) => createdAt);
});

export const afterLatestDirectMessage = (requestedAt: number, latest: Option.Option<number>) =>
  Option.match(latest, {
    onNone: () => requestedAt,
    onSome: (tailTime) => Math.max(requestedAt, tailTime + 1),
  });

interface DirectMessagePairOptions {
  readonly ctx: SessionCtx;
  readonly toMemberId: string;
}

export const lockDirectMessagePair = Effect.fn("message.lockDirectMessagePair.client")(function* ({
  ctx,
  toMemberId,
}: DirectMessagePairOptions) {
  const tx = yield* TransactionService;

  const assertParticipantsAllowed = Effect.gen(function* () {
    yield* tx
      .run(isMemberFull(ctx)(builder.member).one())
      .pipe(Effect.andThen(Option.fromNullable));

    const recipient = yield* tx
      .run(
        builder.member
          .where("id", "=", toMemberId)
          .where("organizationId", "=", ctx.orgId)
          .whereExists("user", hasName)
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
    if (recipient.deactivated) {
      return yield* new NotAllowedException({
        message: "You are not allowed to message this member",
      });
    }
  });

  yield* assertParticipantsAllowed;
  yield* lockConversationPair({ fromMemberId: ctx.memberId, toMemberId });
  yield* assertParticipantsAllowed;
});

interface ScopeDirectMessageOptions {
  readonly content: JSONContent;
  readonly orgId: string;
  readonly pairMemberIds: ReadonlyArray<string>;
}

const mentionedOutsideMembers = Effect.fn("message.mentionedOutsideMembers")(function* ({
  content,
  orgId,
  pairMemberIds,
}: ScopeDirectMessageOptions) {
  const tx = yield* TransactionService;

  const mentionedIds = outsidePairMentionIds(content, pairMemberIds);
  if (Array.isEmptyReadonlyArray(mentionedIds)) return [];

  const members = yield* tx.run(
    builder.member.where("organizationId", "=", orgId).where("id", "IN", [...mentionedIds]),
  );

  return Array.filter(mentionedIds, (mentionedId) =>
    Array.some(members, (member) => member.id === mentionedId),
  );
});

export const scopeDirectMessage = Effect.fn("message.scopeDirectMessage.client")(function* (
  options: ScopeDirectMessageOptions,
) {
  return {
    content: scopeDirectMessageMentions(options.content, options.pairMemberIds),
    mentionedOutsideMemberIds: yield* mentionedOutsideMembers(options),
  };
});

interface DeliverDirectMessageOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly toMemberId: string;
  readonly conversationId: string;
  readonly reverseConversationId: string;
  readonly createdAt: number;
}

export const deliverDirectMessage = Effect.fn("message.deliverDirectMessage.client")(function* ({
  ctx,
  messageId,
  toMemberId,
  conversationId,
  reverseConversationId,
  createdAt,
}: DeliverDirectMessageOptions) {
  const sent = {
    memberId: ctx.memberId,
    subject: { kind: "dm" as const, id: toMemberId },
    position: {
      streamKind: "dm" as const,
      streamId: toMemberId,
      key: dmStreamKey(createdAt, messageId),
    },
    at: yield* Clock.currentTimeMillis,
  };

  yield* applyActivityActs([
    { _tag: "replied", ...sent },
    { _tag: "readThrough", ...sent },
  ]);

  if (toMemberId === ctx.memberId) {
    yield* touchSenderConversation({
      fromMemberId: ctx.memberId,
      toMemberId,
      conversationId,
      createdAt,
    });
    return;
  }

  yield* touchRecipientConversation({
    fromMemberId: ctx.memberId,
    toMemberId,
    conversationId,
    createdAt,
  });
  yield* touchSenderConversation({
    fromMemberId: toMemberId,
    toMemberId: ctx.memberId,
    conversationId: reverseConversationId,
    createdAt,
  });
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
                .where("uploadStaged", "=", false)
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
