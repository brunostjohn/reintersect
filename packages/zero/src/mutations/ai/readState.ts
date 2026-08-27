import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { accessibleAgentConversationById } from "#helpers/index";

export const aiReadStateClientMutators = {
  markConversationRead: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      readStateId: Cuid2Schema,
      lastReadAt: Schema.Number,
    }),
    Effect.fn("ai.markConversationRead.client")(function* ({
      args: { conversationId, readStateId, lastReadAt },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(
          builder.memberAgentConversationRead
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onSome: (read) =>
          tx.mutate.memberAgentConversationRead
            .update({
              id: read.id,
              lastReadAt: Math.max(read.lastReadAt, lastReadAt),
              markedUnreadAt: null,
            })
            .pipe(Effect.when(() => read.lastReadAt < lastReadAt || read.markedUnreadAt !== null)),
        onNone: () =>
          tx.mutate.memberAgentConversationRead.insert({
            id: readStateId,
            memberId,
            conversationId,
            lastReadAt,
          }),
      });
    }),
  ),

  markConversationUnread: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      readStateId: Cuid2Schema,
    }),
    Effect.fn("ai.markConversationUnread.client")(function* ({
      args: { conversationId, readStateId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(
          builder.memberAgentConversationRead
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onSome: ({ id }) =>
          tx.mutate.memberAgentConversationRead.update({ id, markedUnreadAt: now }),
        onNone: () =>
          tx.mutate.memberAgentConversationRead.insert({
            id: readStateId,
            memberId,
            conversationId,
            lastReadAt: 0,
            markedUnreadAt: now,
          }),
      });
    }),
  ),

  muteConversation: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      muteId: Cuid2Schema,
    }),
    Effect.fn("ai.muteConversation.client")(function* ({
      args: { conversationId, muteId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx.run(
        builder.memberAgentConversationMute
          .where("conversationId", "=", conversationId)
          .where("memberId", "=", memberId)
          .one(),
      );

      if (existing) return;

      yield* tx.mutate.memberAgentConversationMute.insert({
        id: muteId,
        memberId,
        conversationId,
        createdAt: now,
      });
    }),
  ),

  unmuteConversation: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
    }),
    Effect.fn("ai.unmuteConversation.client")(function* ({
      args: { conversationId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(
          builder.memberAgentConversationMute
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(existing, ({ id }) =>
        tx.mutate.memberAgentConversationMute.delete({ id }),
      );
    }),
  ),
};
