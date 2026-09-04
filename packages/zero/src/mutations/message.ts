import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { hasName, isMemberFull } from "#helpers/index";
import { lockConversationPair } from "#mutations/locking";
import {
  assertMessageOwnership,
  decrementConversationCounts,
  decrementUnreadCount,
  touchRecipientConversation,
  touchSenderConversation,
} from "#mutations/message.utils";

export const messageCoreClientMutators = {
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
      args: {
        content,
        toMemberId,
        id,
        createdAt: requestedCreatedAt,
        conversationId,
        reverseConversationId,
      },
      ctx,
    }) {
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

      const newestMessage = yield* tx
        .run(
          builder.memberChatMessage
            .where(({ and, cmp, or }) =>
              or(
                and(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", toMemberId)),
                and(cmp("fromMemberId", "=", toMemberId), cmp("toMemberId", "=", ctx.memberId)),
              ),
            )
            .orderBy("createdAt", "desc")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const createdAt = Option.match(newestMessage, {
        onNone: () => requestedCreatedAt,
        onSome: ({ createdAt: tailTime }) => Math.max(requestedCreatedAt, tailTime + 1),
      });

      yield* tx.mutate.memberChatMessage.insert({
        id,
        content,
        toMemberId,
        createdAt,
        updatedAt: createdAt,
        fromMemberId: ctx.memberId,
      });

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
    }),
  ),
  readMessages: defineEffectMutator(
    Schema.Struct({
      fromMemberId: Schema.String,
    }),
    Effect.fn("message.readAllMessages.client")(function* ({ args: { fromMemberId }, ctx }) {
      const tx = yield* TransactionService;

      const conversationQuery = builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", ctx.memberId)
        .whereExists("fromMember", (q) =>
          q
            .where("organizationId", "=", ctx.orgId)
            .where("deactivated", "=", false)
            .whereExists("user", hasName),
        )
        .whereExists("toMember", isMemberFull(ctx))
        .one();
      const candidate = yield* tx.run(conversationQuery);

      if (!candidate) return;

      yield* lockConversationPair({
        fromMemberId: candidate.fromMemberId,
        toMemberId: candidate.toMemberId,
      });

      const conversation = yield* tx.run(conversationQuery).pipe(Effect.map(Option.fromNullable));
      const newestMessage = yield* tx
        .run(
          builder.memberChatMessage
            .where("fromMemberId", "=", fromMemberId)
            .where("toMemberId", "=", ctx.memberId)
            .orderBy("createdAt", "desc")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(conversation, ({ id }) =>
        tx.mutate.memberChatConversation.update({
          id,
          unreadCount: 0,
          markedUnreadAt: null,
          ...Option.match(newestMessage, {
            onNone: () => ({}),
            onSome: ({ id: lastReadMessageId }) => ({ lastReadMessageId }),
          }),
        }),
      );
    }),
  ),

  edit: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("message.edit.client")(function* ({ args: { id, content }, ctx }) {
      yield* assertMessageOwnership(id, ctx);

      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.memberChatMessage.update({
        id,
        content,
        editedAt: now,
        updatedAt: now,
      });
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),

    Effect.fn("message.delete.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const candidate = yield* assertMessageOwnership(id, ctx);

      yield* lockConversationPair({
        fromMemberId: candidate.fromMemberId,
        toMemberId: candidate.toMemberId,
      });

      const message = yield* assertMessageOwnership(id, ctx);

      yield* decrementUnreadCount({
        messageId: message.id,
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
