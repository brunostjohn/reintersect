import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { accessibleAgentConversationById, visibleAgentConversationPins } from "#helpers/index";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const AGENT_CONVERSATION_PIN_LIMIT = 7;

export const AgentConversationPinArgsSchema = Schema.Struct({ conversationId: Cuid2Schema });

export const PinAgentConversationArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  conversationId: Cuid2Schema,
  position: Schema.String,
});

export const MovePinnedAgentConversationArgsSchema = Schema.Struct({
  method: Schema.optional(Schema.Literal("drag", "menu")),
  conversationId: Cuid2Schema,
  position: Schema.String,
  beforeConversationId: Schema.NullOr(Cuid2Schema),
  afterConversationId: Schema.NullOr(Cuid2Schema),
});

const ownPin = (memberId: string, conversationId: string) =>
  builder.memberAgentConversationPin
    .where("memberId", "=", memberId)
    .where("conversationId", "=", conversationId)
    .one();

export const activeAgentConversationPins = (ctx: SessionCtx) =>
  visibleAgentConversationPins(ctx)(builder.memberAgentConversationPin);

const requirePinnableConversation = Effect.fn("agentConversationPin.requirePinnableConversation")(
  function* (ctx: SessionCtx, conversationId: string) {
    const tx = yield* TransactionService;

    yield* tx
      .run(
        accessibleAgentConversationById(
          ctx,
          conversationId,
        )(builder.memberAgentConversation)
          .where("archivedAt", "IS", null)
          .one(),
      )
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(new NotAllowedException({ message: "You can't pin that conversation." })),
        ),
      );
  },
);

export const agentConversationPinClientMutators = {
  pin: defineEffectMutator(
    PinAgentConversationArgsSchema,
    Effect.fn("agentConversationPin.pin.client")(function* ({
      args: { id, conversationId, position },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(ownPin(ctx.memberId, conversationId));

      if (existing !== undefined) return;

      yield* requirePinnableConversation(ctx, conversationId);

      const pinned = yield* tx.run(activeAgentConversationPins(ctx));

      yield* Effect.fail(
        new NotAllowedException({ message: "Unpin a conversation to pin another one." }),
      ).pipe(Effect.when(() => pinned.length >= AGENT_CONVERSATION_PIN_LIMIT));

      const lastPosition = pipe(
        Array.last(pinned),
        Option.map((pin) => pin.position),
        Option.getOrNull,
      );

      yield* tx.mutate.memberAgentConversationPin.insert({
        id,
        memberId: ctx.memberId,
        conversationId,
        position: resolveAppendPosition(lastPosition, position),
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),
  unpin: defineEffectMutator(
    AgentConversationPinArgsSchema,
    Effect.fn("agentConversationPin.unpin.client")(function* ({ args: { conversationId }, ctx }) {
      const tx = yield* TransactionService;

      const existing = yield* tx
        .run(ownPin(ctx.memberId, conversationId))
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(existing, ({ id }) =>
        tx.mutate.memberAgentConversationPin.delete({ id }),
      );
    }),
  ),
  move: defineEffectMutator(
    MovePinnedAgentConversationArgsSchema,
    Effect.fn("agentConversationPin.move.client")(function* ({
      args: { conversationId, position, beforeConversationId, afterConversationId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const pin = yield* tx.run(ownPin(ctx.memberId, conversationId));

      if (pin === undefined) return;

      const neighbourPosition = Effect.fn("agentConversationPin.neighbourPosition")(function* (
        neighbourId: string | null,
      ) {
        if (neighbourId === null) return null;

        const neighbour = yield* tx.run(ownPin(ctx.memberId, neighbourId));

        return neighbour?.position ?? null;
      });

      const before = yield* neighbourPosition(beforeConversationId);
      const after = yield* neighbourPosition(afterConversationId);

      yield* tx.mutate.memberAgentConversationPin.update({
        id: pin.id,
        position: resolveBetweenPosition(before, after, position),
        updatedAt: now,
      });
    }),
  ),
};
