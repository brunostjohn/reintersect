import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import {
  COMPACTION_SYSTEM_EVENT_KIND,
  MANUAL_COMPACTION_STALE_MS,
} from "@reintersect/database/browser";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CurrentProduct } from "@reintersect/effect/product";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, FiberRef, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import { resolveAppendPosition } from "#mutations/position";
import { ensureConversationState, updateConversationState } from "#mutations/turnState";
import { guardAgentModel, guardCapability } from "./agentLock.ts";
import {
  AGENT_MESSAGE_SCHEMA_VERSION,
  isGenerationActive,
  upsertParticipant,
} from "./generation.ts";
import { lastPendingQueuedPosition, writableConversation } from "./queue.ts";
import { CompactConversationArgsSchema, EnqueueCompactionArgsSchema } from "./schemas.ts";

export { MANUAL_COMPACTION_STALE_MS };

export const COMPACT_COMMAND_TEXT = "/compact";

export const compactCommandContent = (): ReadonlyJSONValue => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: COMPACT_COMMAND_TEXT }] }],
});

interface GuardCompactableOptions {
  readonly conversationId: string;
  readonly memberId: string;
  readonly now: number;
}

export const guardCompactable = Effect.fn("ai.compaction.guardCompactable")(function* ({
  conversationId,
  memberId,
  now,
}: GuardCompactableOptions) {
  const tx = yield* TransactionService;

  const conversation = yield* writableConversation(conversationId, memberId);

  yield* guardCapability({
    conversationType: conversation.conversationType,
    capability: "compact",
  });

  const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

  if (isGenerationActive(state, now)) {
    return yield* new GenerationInProgressException({
      message: "Stop the current turn or wait for it to finish before compacting.",
    });
  }

  const compactions = yield* tx.run(
    builder.memberAgentConversationSystemEvent
      .where("conversationId", "=", conversationId)
      .where("kind", "=", COMPACTION_SYSTEM_EVENT_KIND)
      .where("updatedAt", ">", now - MANUAL_COMPACTION_STALE_MS),
  );
  const pending = pipe(
    compactions,
    Array.some((event) =>
      Option.exists(
        Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(event.data),
        (data) => data.status === "pending",
      ),
    ),
  );

  if (pending) {
    return yield* new GenerationInProgressException({
      message: "Context is already being compacted.",
    });
  }

  return conversation;
});

interface CompactionRowsOptions {
  readonly conversationId: string;
  readonly memberId: string;
  readonly participantId: string | undefined;
  readonly systemEventId: string;
  readonly eventId: string;
  readonly sortPath: string;
  readonly now: number;
}

export const insertCompactionRows = Effect.fn("ai.compaction.insertRows")(function* ({
  conversationId,
  memberId,
  participantId,
  systemEventId,
  eventId,
  sortPath,
  now,
}: CompactionRowsOptions) {
  const tx = yield* TransactionService;

  yield* upsertParticipant({ conversationId, memberId, participantId, now });

  yield* tx.mutate.memberAgentConversationSystemEvent.insert({
    id: systemEventId,
    conversationId,
    actorId: memberId,
    kind: COMPACTION_SYSTEM_EVENT_KIND,
    data: { status: "pending" },
    schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
  });

  yield* tx.mutate.memberAgentConversationEvent.insert({
    id: eventId,
    conversationId,
    sortPath,
    systemEventId,
  });

  const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

  yield* updateConversationState({ id: conversationId, eventCount: state.eventCount + 1 });
});

interface ConsumeBankedCompactionOptions {
  readonly conversationId: string;
  readonly queuedMessageId: string;
  readonly now: number;
}

export const consumeBankedCompaction = Effect.fn("ai.compaction.consumeBanked")(function* ({
  conversationId,
  queuedMessageId,
  now,
}: ConsumeBankedCompactionOptions) {
  const tx = yield* TransactionService;

  const row = yield* tx
    .run(
      builder.memberAgentConversationQueuedMessage
        .where("id", "=", queuedMessageId)
        .where("conversationId", "=", conversationId)
        .one(),
    )
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(Option.filter(({ kind, status }) => kind === "Compact" && status === "Pending")),
      Effect.filterOrFail(
        Option.isSome,
        () => new NotAllowedException({ message: "This queued command can no longer be run." }),
      ),
    );

  yield* tx.mutate.memberAgentConversationQueuedMessage.update({
    id: row.value.id,
    status: "Consumed",
    consumedAt: now,
    updatedAt: now,
  });
});

export const aiCompactionClientMutators = {
  compactConversation: defineEffectMutator(
    CompactConversationArgsSchema,
    Effect.fn("ai.compactConversation.client")(function* ({
      args: {
        conversationId,
        systemEventId,
        eventId,
        participantId,
        modelProvider,
        queuedMessageId,
      },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversationSystemEvent.where("id", "=", systemEventId).one(),
      );

      if (existing) return;

      const conversation = yield* guardCompactable({ conversationId, memberId, now });

      yield* guardAgentModel({ conversationType: conversation.conversationType, modelProvider });

      yield* Effect.transposeMapOption(Option.fromNullable(queuedMessageId), (rowId) =>
        consumeBankedCompaction({ conversationId, queuedMessageId: rowId, now }),
      );

      yield* insertCompactionRows({
        conversationId,
        memberId,
        participantId,
        systemEventId,
        eventId,
        sortPath: eventId,
        now,
      });
    }),
  ),

  enqueueCompaction: defineEffectMutator(
    EnqueueCompactionArgsSchema,
    Effect.fn("ai.enqueueCompaction.client")(function* ({
      args: { conversationId, id, position, participantId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversationQueuedMessage.where("id", "=", id).one(),
      );

      if (existing) return;

      const conversation = yield* writableConversation(conversationId, memberId);

      yield* guardCapability({
        conversationType: conversation.conversationType,
        capability: "compact",
      });

      const lastPosition = yield* lastPendingQueuedPosition(conversationId);

      yield* tx.mutate.memberAgentConversationQueuedMessage.insert({
        product: yield* FiberRef.get(CurrentProduct),
        id,
        conversationId,
        authorId: memberId,
        kind: "Compact",
        status: "Pending",
        content: compactCommandContent(),
        position: resolveAppendPosition(lastPosition, position),
        attachmentIds: [],
        drainAttempts: 0,
        createdAt: now,
        updatedAt: now,
      });

      yield* upsertParticipant({ conversationId, memberId, participantId, now });
    }),
  ),
};
