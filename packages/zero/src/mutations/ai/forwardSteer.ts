import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { UlidSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { ensureConversationState } from "#mutations/turnState";
import { guardCapability } from "./agentLock.ts";
import { isGenerationActive } from "./generation.ts";
import { insertSteerRows } from "./queue.ts";

const FORWARDED_STEER_ROW_PREFIX = "run-steer-";

export const forwardedSteerRowId = (runId: string, messageId: string) =>
  `${FORWARDED_STEER_ROW_PREFIX}${runId}-${messageId}`;

export interface QueuedSteerRow {
  readonly id: string;
  readonly kind: string;
}

export const isForwardedSteerRow = ({ id, kind }: QueuedSteerRow) =>
  kind === "Steer" && id.startsWith(FORWARDED_STEER_ROW_PREFIX);

export const ForwardSteerArgsSchema = Schema.Struct({
  conversationId: Schema.String,
  queueRowId: Schema.String.pipe(Schema.startsWith(FORWARDED_STEER_ROW_PREFIX)),
  eventId: UlidSchema,
  userMessageId: Schema.String,
  authorMemberId: Schema.String,
  content: Schema.Any,
});

export const aiSteerSystemMutators = {
  forwardSteer: defineEffectMutator(
    ForwardSteerArgsSchema,
    Effect.fn("ai.forwardSteer.client")(function* ({
      args: { conversationId, queueRowId, eventId, userMessageId, authorMemberId, content },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversationQueuedMessage.where("id", "=", queueRowId).one(),
      );

      if (existing) return;

      const conversation = yield* tx
        .run(
          builder.memberAgentConversation
            .where("id", "=", conversationId)
            .where("purpose", "=", "execute")
            .where("deletedAt", "IS", null)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

      if (!isGenerationActive(state, now)) return;

      yield* guardCapability({
        conversationType: conversation.conversationType,
        capability: "steer",
      });

      const lastEvent = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .orderBy("sortPath", "desc")
          .one(),
      );

      yield* insertSteerRows({
        conversationId,
        memberId: authorMemberId,
        queueRowId,
        eventId,
        sortPath: clampSortPath({
          candidate: eventId,
          lastSortPath: lastEvent?.sortPath ?? null,
          nowMs: now,
        }),
        userMessage: { id: userMessageId, content },
        participantId: undefined,
        forwarded: true,
        conversation,
        now,
      });
    }),
  ),
};
