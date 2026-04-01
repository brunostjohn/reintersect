import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { NotAllowedException } from "@/zero/effect/errors";

type IncrementUnreadCountArgs = {
  fromMemberId: string;
  toMemberId: string;
};

const incrementUnreadCount = Effect.fn("message.incrementUnreadCount.client")(function* ({
  fromMemberId,
  toMemberId,
}: IncrementUnreadCountArgs) {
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

type ClearUnreadCountArgs = {
  fromMemberId: string;
  toMemberId: string;
};

const clearUnreadCount = Effect.fn("message.clearUnreadCount.client")(function* ({
  fromMemberId,
  toMemberId,
}: ClearUnreadCountArgs) {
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

export const messageClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      toMemberId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("message.create.client")(function* ({
      args: { content, toMemberId, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const { deactivated } = yield* tx
        .run(builder.member.where("id", "=", toMemberId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      if (deactivated) {
        return yield* Effect.fail(
          new NotAllowedException({ message: "You are not allowed to message this member" }),
        );
      }

      yield* tx.mutate.memberChatMessage.insert({
        id,
        content,
        toMemberId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        fromMemberId: memberId,
      });
      yield* incrementUnreadCount({ fromMemberId: memberId, toMemberId: toMemberId });

      yield* clearUnreadCount({ fromMemberId: toMemberId, toMemberId: memberId });
    }),
  ),
  readMessages: defineEffectMutator(
    Schema.Struct({
      fromMemberId: Schema.String,
    }),
    Effect.fn("message.readAllMessages.client")(function* ({
      args: { fromMemberId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const conversation = yield* tx.run(
        builder.memberChatConversation
          .where("fromMemberId", "=", fromMemberId)
          .where("toMemberId", "=", memberId)
          .one(),
      );

      const newestMessage = yield* tx.run(
        builder.memberChatMessage
          .where("fromMemberId", "=", fromMemberId)
          .where("toMemberId", "=", memberId)
          .orderBy("createdAt", "desc")
          .one(),
      );

      if (!(conversation && newestMessage)) {
        return;
      }

      yield* tx.mutate.memberChatConversation.update({
        id: conversation.id,
        lastReadMessageId: newestMessage?.id,
        unreadCount: 0,
      });
    }),
  ),
};
