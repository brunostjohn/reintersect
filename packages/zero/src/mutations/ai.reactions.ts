import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException } from "#effect/errors";
import {
  accessibleAgentConversationById,
  reactableAgentConversationById,
  sharedAgentConversation,
} from "#helpers/index";
import { messageEvent, ownMessageReaction } from "#mutations/ai/helpers";
import {
  AddMessageReactionArgsSchema,
  RemoveMessageReactionArgsSchema,
} from "#mutations/ai/schemas";

export const aiReactionClientMutators = {
  addMessageReaction: defineEffectMutator(
    AddMessageReactionArgsSchema,
    Effect.fn("ai.addMessageReaction.client")(function* ({
      args: { conversationId, messageId, emoji, id, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const event = yield* tx
        .run(
          messageEvent(conversationId, messageId)
            .whereExists(
              "conversation",
              (conversation) =>
                sharedAgentConversation()(
                  reactableAgentConversationById(ctx, conversationId)(conversation),
                ),
              { scalar: true },
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(ownMessageReaction({ messageId, emoji, memberId: ctx.memberId }))
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isSome(existing))
        return yield* new AlreadyExistsException({
          message: "Reaction already exists",
          entityName: "memberAgentConversationMessageReaction",
        });

      yield* tx.mutate.memberAgentConversationMessageReaction.insert({
        id,
        createdAt,
        updatedAt: createdAt,
        memberId: ctx.memberId,
        emoji,
        ...(event.userMessageId === messageId
          ? { userMessageId: messageId }
          : { assistantMessageId: messageId }),
      });
    }),
  ),
  removeMessageReaction: defineEffectMutator(
    RemoveMessageReactionArgsSchema,
    Effect.fn("ai.removeMessageReaction.client")(function* ({
      args: { conversationId, messageId, emoji },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          messageEvent(conversationId, messageId)
            .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
              scalar: true,
            })
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const reaction = yield* tx
        .run(ownMessageReaction({ messageId, emoji, memberId: ctx.memberId }))
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversationMessageReaction.delete({ id: reaction.id });
    }),
  ),
};
