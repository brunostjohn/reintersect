import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import {
  assertMessageOwnership,
  decrementConversationCounts,
  decrementUnreadCount,
  touchRecipientConversation,
  touchSenderConversation,
} from "#mutations/message.utils";

export const messageClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      toMemberId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
      conversationId: Cuid2Schema,
      reverseConversationId: Cuid2Schema,
    }),
    Effect.fn("message.create.client")(function* ({
      args: { content, toMemberId, id, createdAt, conversationId, reverseConversationId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const { deactivated } = yield* tx
        .run(builder.member.where("id", "=", toMemberId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      if (deactivated) {
        return yield* new NotAllowedException({
          message: "You are not allowed to message this member",
        });
      }

      yield* tx.mutate.memberChatMessage.insert({
        id,
        content,
        toMemberId,
        createdAt,
        updatedAt: createdAt,
        fromMemberId: memberId,
      });

      yield* touchRecipientConversation({
        fromMemberId: memberId,
        toMemberId,
        conversationId,
        createdAt,
      });

      yield* touchSenderConversation({
        fromMemberId: toMemberId,
        toMemberId: memberId,
        conversationId: reverseConversationId,
        createdAt,
      });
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

  edit: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("message.edit.client")(function* ({ args: { id, content }, ctx: { memberId } }) {
      yield* assertMessageOwnership(id, memberId);

      const tx = yield* TransactionService;

      yield* tx.mutate.memberChatMessage.update({
        id,
        content,
        editedAt: Date.now(),
        updatedAt: Date.now(),
      });
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),

    Effect.fn("message.delete.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      const message = yield* assertMessageOwnership(id, memberId);

      yield* decrementUnreadCount({
        fromMemberId: message.fromMemberId,
        toMemberId: message.toMemberId,
        messageCreatedAt: message.createdAt,
      });

      yield* decrementConversationCounts({
        fromMemberId: message.fromMemberId,
        toMemberId: message.toMemberId,
      });

      yield* tx.mutate.memberChatMessage.delete({ id });
    }),
  ),
};
