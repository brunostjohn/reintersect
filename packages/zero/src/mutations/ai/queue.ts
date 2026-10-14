import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CurrentProduct } from "@reintersect/effect/product";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Clock, Effect, FiberRef, Option } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { writableAgentConversationById } from "#helpers/index";
import { clearActivityItemOnAct } from "#mutations/activityItem";
import {
  deterministicKeyBetween,
  positionBound,
  resolveAppendPosition,
  resolveBetweenPosition,
} from "#mutations/position";
import { guardAgentModel, guardCapability } from "./agentLock.ts";
import { upsertMessageAttachments } from "./attachments.ts";
import {
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiGenerationClientMutators,
  bumpSharedParticipants,
  isGenerationActive,
  pendingAssistantTurn,
  stampSharedReply,
  upsertParticipant,
} from "./generation.ts";
import {
  EnqueueMessageArgsSchema,
  RemoveQueuedMessageArgsSchema,
  ReorderQueuedMessageArgsSchema,
  ResumeQueueArgsSchema,
  SendQueuedMessageNowArgsSchema,
  SteerGenerationArgsSchema,
} from "./schemas.ts";
import { upsertTranscriptRows } from "./transcript.ts";

export const nextQueuePosition = (last: string | null) =>
  generateKeyBetween(positionBound(last), null);

export const writableConversation = Effect.fn("ai.queue.writableConversation")(function* (
  conversationId: string,
  memberId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      writableAgentConversationById(
        { memberId },
        conversationId,
      )(builder.memberAgentConversation).one(),
    )
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.filterOrFail(
        Option.isSome,
        () =>
          new NotAllowedException({
            message: "You don't have access to this conversation.",
          }),
      ),
      Effect.map((conversation) => conversation.value),
    );
});

export const lastPendingQueuedPosition = Effect.fn("ai.queue.lastPendingPosition")(function* (
  conversationId: string,
) {
  const tx = yield* TransactionService;

  const last = yield* tx.run(
    builder.memberAgentConversationQueuedMessage
      .where("conversationId", "=", conversationId)
      .where("kind", "IN", ["Queued", "Compact"])
      .where("status", "=", "Pending")
      .orderBy("position", "desc")
      .one(),
  );

  return last?.position ?? null;
});

const firstPendingQueuedPosition = Effect.fn("ai.queue.firstPendingPosition")(function* (
  conversationId: string,
) {
  const tx = yield* TransactionService;

  const first = yield* tx.run(
    builder.memberAgentConversationQueuedMessage
      .where("conversationId", "=", conversationId)
      .where("kind", "IN", ["Queued", "Compact"])
      .where("status", "=", "Pending")
      .orderBy("position", "asc")
      .one(),
  );

  return first?.position ?? null;
});

interface SteerRowsOptions {
  readonly conversationId: string;
  readonly memberId: string;
  readonly queueRowId: string;
  readonly eventId: string;
  readonly sortPath: string;
  readonly userMessage: { readonly id: string; readonly content: ReadonlyJSONValue };
  readonly attachmentIds?: readonly string[];
  readonly participantId: string | undefined;
  readonly conversation: {
    readonly memberId: string;
    readonly hasMultipleParticipants: boolean;
    readonly eventCount: number;
    readonly messageCount: number;
  };
  readonly now: number;
}

export const insertSteerRows = Effect.fn("ai.queue.insertSteerRows")(function* ({
  conversationId,
  memberId,
  queueRowId,
  eventId,
  sortPath,
  userMessage,
  attachmentIds = [],
  participantId,
  conversation,
  now,
}: SteerRowsOptions) {
  const tx = yield* TransactionService;

  yield* upsertParticipant({ conversationId, memberId, participantId, now });

  yield* tx.mutate.memberAgentConversationUserMessage.upsert({
    id: userMessage.id,
    conversationId,
    authorId: memberId,
    content: userMessage.content,
    schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
  });

  yield* tx.mutate.memberAgentConversationEvent.upsert({
    id: eventId,
    conversationId,
    sortPath,
    userMessageId: userMessage.id,
  });

  yield* upsertMessageAttachments({ userMessageId: userMessage.id, attachmentIds, now });

  const firstPosition = yield* firstPendingQueuedPosition(conversationId);

  yield* tx.mutate.memberAgentConversationQueuedMessage.insert({
    product: yield* FiberRef.get(CurrentProduct),
    id: queueRowId,
    conversationId,
    authorId: memberId,
    kind: "Steer",
    status: "Pending",
    content: userMessage.content,
    position: deterministicKeyBetween(null, positionBound(firstPosition)),
    attachmentIds: [],
    eventId,
    drainAttempts: 0,
    createdAt: now,
    updatedAt: now,
  });

  yield* tx.mutate.memberAgentConversation.update({
    id: conversationId,
    ...(conversation.memberId !== memberId &&
      !conversation.hasMultipleParticipants && { hasMultipleParticipants: true }),
    eventCount: conversation.eventCount + 1,
    messageCount: conversation.messageCount + 1,
    lastMessageAt: now,
    archivedAt: null,
    updatedAt: now,
  });
  yield* clearActivityItemOnAct({
    memberId,
    subjectKey: activitySubjectKey("agentChat", conversationId),
    act: "reply",
  });
});

export const aiQueueClientMutators = {
  enqueueMessage: defineEffectMutator(
    EnqueueMessageArgsSchema,
    Effect.fn("ai.enqueueMessage.client")(function* ({
      args: { conversationId, id, content, position, participantId, attachmentIds = [] },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversationQueuedMessage.where("id", "=", id).one(),
      );

      if (existing) return;

      const conversation = yield* writableConversation(conversationId, memberId);

      const lastPosition = yield* lastPendingQueuedPosition(conversationId);

      yield* tx.mutate.memberAgentConversationQueuedMessage.insert({
        product: yield* FiberRef.get(CurrentProduct),
        id,
        conversationId,
        authorId: memberId,
        kind: "Queued",
        status: "Pending",
        content,
        position: resolveAppendPosition(lastPosition, position),
        attachmentIds: [...attachmentIds],
        drainAttempts: 0,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversation
        .update({ id: conversationId, archivedAt: null })
        .pipe(Effect.when(() => conversation.archivedAt !== null));

      yield* upsertParticipant({ conversationId, memberId, participantId, now });
      yield* stampSharedReply({ conversationId, memberId, now });
      yield* bumpSharedParticipants({ conversationId, actorMemberId: memberId, now });
      yield* clearActivityItemOnAct({
        memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "reply",
      });
    }),
  ),

  removeQueuedMessage: defineEffectMutator(
    RemoveQueuedMessageArgsSchema,
    Effect.fn("ai.removeQueuedMessage.client")(function* ({
      args: { conversationId, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* writableConversation(conversationId, memberId);

      const row = yield* tx
        .run(
          builder.memberAgentConversationQueuedMessage
            .where("id", "=", id)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(
        Option.filter(row, ({ status }) => status === "Pending"),
        () => tx.mutate.memberAgentConversationQueuedMessage.delete({ id }),
      );
    }),
  ),

  resumeQueue: defineEffectMutator(
    ResumeQueueArgsSchema,
    Effect.fn("ai.resumeQueue.client")(function* ({ args: { conversationId }, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* writableConversation(conversationId, memberId);

      yield* tx.mutate.memberAgentConversation.update({
        id: conversationId,
        queuePausedAt: null,
        updatedAt: now,
      });
      yield* clearActivityItemOnAct({
        memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "retry",
      });
    }),
  ),

  reorderQueuedMessage: defineEffectMutator(
    ReorderQueuedMessageArgsSchema,
    Effect.fn("ai.reorderQueuedMessage.client")(function* ({
      args: { conversationId, id, position, beforeId, afterId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* writableConversation(conversationId, memberId);

      const row = yield* tx
        .run(
          builder.memberAgentConversationQueuedMessage
            .where("id", "=", id)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      const reorderable = Option.filter(
        row,
        ({ kind, status }) => kind !== "Steer" && status === "Pending",
      );

      const neighborPosition = Effect.fn("ai.queue.neighborPosition")(function* (
        neighborId: string | null,
      ) {
        if (neighborId === null) return null;

        const neighbor = yield* tx.run(
          builder.memberAgentConversationQueuedMessage
            .where("id", "=", neighborId)
            .where("conversationId", "=", conversationId)
            .where("status", "=", "Pending")
            .one(),
        );

        return neighbor?.position ?? null;
      });

      yield* Effect.transposeMapOption(reorderable, () =>
        Effect.gen(function* () {
          const before = yield* neighborPosition(beforeId);
          const after = yield* neighborPosition(afterId);

          yield* tx.mutate.memberAgentConversationQueuedMessage.update({
            id,
            position: resolveBetweenPosition(before, after, position),
            updatedAt: now,
          });
        }),
      );
    }),
  ),

  steerGeneration: defineEffectMutator(
    SteerGenerationArgsSchema,
    Effect.fn("ai.steerGeneration.client")(function* ({
      args: {
        conversationId,
        streamId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        conversationType,
        modelProvider,
        modelId,
        reasoningEffort,
        posthogSessionId,
        userMessage,
        attachmentIds,
        queueRowId,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      const conversation = yield* writableConversation(conversationId, ctx.memberId);

      yield* Effect.if(isGenerationActive(conversation, now), {
        onTrue: () =>
          Effect.gen(function* () {
            yield* guardCapability({
              conversationType: conversation.conversationType,
              capability: "steer",
            });

            yield* insertSteerRows({
              conversationId,
              memberId: ctx.memberId,
              queueRowId,
              eventId,
              sortPath: eventId,
              userMessage,
              attachmentIds,
              participantId,
              conversation,
              now,
            });
          }),
        onFalse: () =>
          aiGenerationClientMutators.startGeneration.effect({
            args: {
              conversationId,
              streamId,
              eventId,
              assistantMessageId,
              assistantEventId,
              participantId,
              startedAt,
              conversationType,
              modelProvider,
              modelId,
              reasoningEffort,
              posthogSessionId,
              userMessage,
              attachmentIds,
            },
            ctx,
          }),
      });
    }),
  ),

  sendQueuedMessageNow: defineEffectMutator(
    SendQueuedMessageNowArgsSchema,
    Effect.fn("ai.sendQueuedMessageNow.client")(function* ({
      args: {
        conversationId,
        queuedMessageId,
        userMessageId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        modelProvider,
        modelId,
        reasoningEffort,
      },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      const conversation = yield* writableConversation(conversationId, memberId);

      const row = yield* tx
        .run(
          builder.memberAgentConversationQueuedMessage
            .where("id", "=", queuedMessageId)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.map(
            Option.filter(({ kind, status }) => kind === "Queued" && status === "Pending"),
          ),
        );

      yield* Effect.transposeMapOption(row, (queued) =>
        Effect.if(isGenerationActive(conversation, now), {
          onTrue: () =>
            Effect.gen(function* () {
              yield* guardCapability({
                conversationType: conversation.conversationType,
                capability: "steer",
              });

              yield* upsertParticipant({ conversationId, memberId, participantId, now });

              yield* tx.mutate.memberAgentConversationUserMessage.upsert({
                id: userMessageId,
                conversationId,
                authorId: queued.authorId,
                content: queued.content,
                schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
                createdAt: now,
                updatedAt: now,
              });

              yield* tx.mutate.memberAgentConversationEvent.upsert({
                id: eventId,
                conversationId,
                sortPath: eventId,
                userMessageId,
              });

              yield* upsertMessageAttachments({
                userMessageId,
                attachmentIds: queued.attachmentIds,
                now,
              });

              yield* tx.mutate.memberAgentConversationQueuedMessage.update({
                id: queuedMessageId,
                kind: "Steer",
                eventId,
                updatedAt: now,
              });

              yield* tx.mutate.memberAgentConversation.update({
                id: conversationId,
                ...(queued.authorId !== conversation.memberId &&
                  !conversation.hasMultipleParticipants && { hasMultipleParticipants: true }),
                eventCount: conversation.eventCount + 1,
                messageCount: conversation.messageCount + 1,
                lastMessageAt: now,
                archivedAt: null,
                updatedAt: now,
              });
            }),
          onFalse: () =>
            Effect.gen(function* () {
              yield* guardAgentModel({
                conversationType: conversation.conversationType,
                modelProvider,
              });

              yield* tx.mutate.memberAgentConversationQueuedMessage.update({
                id: queuedMessageId,
                status: "Consumed",
                consumedAt: now,
                updatedAt: now,
              });

              yield* tx.mutate.memberAgentConversation.update({
                id: conversationId,
                generationRequestedAt: now,
                generationRequestedById: memberId,
                hasError: false,
                queuePausedAt: null,
                ...((queued.authorId !== conversation.memberId ||
                  conversation.memberId !== memberId) &&
                  !conversation.hasMultipleParticipants && { hasMultipleParticipants: true }),
                modelProvider,
                modelId,
                ...(reasoningEffort !== undefined && { reasoningEffort }),
                eventCount: conversation.eventCount + 2,
                messageCount: conversation.messageCount + 2,
                lastMessageAt: now,
                archivedAt: null,
                updatedAt: now,
              });

              yield* upsertParticipant({ conversationId, memberId, participantId, now });

              yield* tx.mutate.memberAgentConversationUserMessage.upsert({
                id: userMessageId,
                conversationId,
                authorId: queued.authorId,
                content: queued.content,
                schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
                createdAt: now,
                updatedAt: now,
              });

              yield* tx.mutate.memberAgentConversationEvent.upsert({
                id: eventId,
                conversationId,
                sortPath: eventId,
                userMessageId,
              });

              yield* upsertMessageAttachments({
                userMessageId,
                attachmentIds: queued.attachmentIds,
                now,
              });

              const pending = pendingAssistantTurn({
                conversationId,
                messageId: assistantMessageId,
                parentEvent: { id: assistantEventId, sortPath: assistantEventId },
                startedAt,
              });

              yield* tx.mutate.memberAgentConversationAssistantMessage.upsert({
                id: assistantMessageId,
                conversationId,
                triggeredById: memberId,
                ...pending.columns,
                modelProvider,
                modelId,
                reasoningEffort,
                createdAt: now,
                updatedAt: now,
              });

              yield* tx.mutate.memberAgentConversationEvent.upsert({
                id: assistantEventId,
                conversationId,
                sortPath: assistantEventId,
                assistantMessageId,
              });

              yield* upsertTranscriptRows({ rows: pending.rows, now });
            }),
        }),
      );
    }),
  ),
};
