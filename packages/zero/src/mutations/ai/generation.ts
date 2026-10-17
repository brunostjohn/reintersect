import { pendingTurnRows, type TranscriptParentEvent } from "@reintersect/database/agentTranscript";
import { COMPACTION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  activitySubjectKey,
  CompactionSystemEventDataSchema,
  ConversationTypeSchema,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import { LEGACY_CONVERSATION_INSERT_DEFAULTS, writableAgentConversationById } from "#helpers/index";
import { clearActivityItemOnAct } from "#mutations/activityItem";
import { ensureConversationState, updateConversationState } from "#mutations/turnState";
import { guardAgentLock, guardAgentModel, guardCapability } from "./agentLock.ts";
import { upsertMessageAttachments } from "./attachments.ts";
import { updateConversationOnSend } from "./helpers.ts";
import { ContinueGenerationArgsSchema, StartGenerationArgsSchema } from "./schemas.ts";
import { applyWorkspaceAutoShare } from "./share.ts";
import {
  assistantMessageColumns,
  deleteTurnTranscript,
  upsertTranscriptRows,
} from "./transcript.ts";

export const AGENT_MESSAGE_SCHEMA_VERSION = 1;
export const GENERATION_REQUEST_STALE_MS = 30_000;

export interface GenerationLifecycleFields {
  ongoingStreamId: string | null;
  generationRequestedAt: number | null;
}

export const isGenerationActive = (conversation: GenerationLifecycleFields, now: number) =>
  conversation.ongoingStreamId !== null ||
  (conversation.generationRequestedAt !== null &&
    now - conversation.generationRequestedAt < GENERATION_REQUEST_STALE_MS);

export const assistantPlaceholderMessage = (assistantMessageId: string, startedAt: number) => ({
  id: assistantMessageId,
  role: "assistant" as const,
  parts: [{ type: "step-start" as const, startedAt }],
  metadata: { timing: { startedAt, steps: [] } },
});

interface PendingAssistantTurnOptions {
  readonly conversationId: string;
  readonly messageId: string;
  readonly parentEvent: TranscriptParentEvent;
  readonly startedAt: number;
}

export const pendingAssistantTurn = ({
  conversationId,
  messageId,
  parentEvent,
  startedAt,
}: PendingAssistantTurnOptions) => {
  const rows = pendingTurnRows({ conversationId, parentEvent, messageId, startedAt });

  return {
    rows,
    columns: assistantMessageColumns({
      message: assistantPlaceholderMessage(messageId, startedAt),
      rows,
    }),
  };
};

interface AssistantTextMessageOptions {
  readonly id: string;
  readonly text: string;
  readonly at: number;
}

export const assistantTextMessage = ({ id, text, at }: AssistantTextMessageOptions) => ({
  id,
  role: "assistant" as const,
  parts: [{ type: "text" as const, text, state: "done" as const }],
  metadata: { timing: { startedAt: at, finishedAt: at, steps: [] } },
});

interface CompactionCandidate {
  readonly systemEvent?: { readonly kind: string; readonly data: unknown } | null;
}

const isCompletedCompaction = (event: CompactionCandidate) =>
  event.systemEvent != null &&
  event.systemEvent.kind === COMPACTION_SYSTEM_EVENT_KIND &&
  Option.exists(
    Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(event.systemEvent.data),
    (data) => data.status === "done",
  );

const compactedAfterError = () =>
  new NotAllowedException({
    message: "Context was compacted after this message.",
  });

const hasCompletedCompactionAfter = Effect.fn("ai.hasCompletedCompactionAfter")(function* (
  conversationId: string,
  sortPath: string,
) {
  const tx = yield* TransactionService;

  const events = yield* tx.run(
    builder.memberAgentConversationEvent
      .where("conversationId", "=", conversationId)
      .where("parentId", "IS", null)
      .where("sortPath", ">", sortPath)
      .related("systemEvent"),
  );

  return pipe(events, Array.some(isCompletedCompaction));
});

export const upsertParticipant = Effect.fn("ai.upsertParticipant")(function* (options: {
  conversationId: string;
  memberId: string;
  participantId: string | undefined;
  now: number;
}) {
  const tx = yield* TransactionService;

  const existing = yield* tx
    .run(
      builder.memberAgentConversationParticipant
        .where("conversationId", "=", options.conversationId)
        .where("memberId", "=", options.memberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(existing, {
    onSome: ({ id }) =>
      tx.mutate.memberAgentConversationParticipant.update({
        id,
        lastParticipatedAt: options.now,
        updatedAt: options.now,
      }),
    onNone: () =>
      Effect.transposeMapOption(Option.fromNullable(options.participantId), (participantId) =>
        tx.mutate.memberAgentConversationParticipant.insert({
          id: participantId,
          memberId: options.memberId,
          conversationId: options.conversationId,
          lastParticipatedAt: options.now,
          createdAt: options.now,
          updatedAt: options.now,
        }),
      ),
  });
});

export const stampSharedReply = Effect.fn("ai.stampSharedReply")(function* (options: {
  conversationId: string;
  memberId: string;
  now: number;
}) {
  const tx = yield* TransactionService;

  const awaitingReply = yield* tx
    .run(
      builder.memberAgentConversationParticipant
        .where("conversationId", "=", options.conversationId)
        .where("memberId", "=", options.memberId)
        .where("sharedAt", "IS NOT", null)
        .where("sharedReplyAt", "IS", null)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(awaitingReply, ({ id }) =>
    tx.mutate.memberAgentConversationParticipant.update({
      id,
      sharedReplyAt: options.now,
      lastParticipatedAt: options.now,
      updatedAt: options.now,
    }),
  );
});

export const bumpSharedParticipants = Effect.fn("ai.bumpSharedParticipants")(function* (options: {
  conversationId: string;
  actorMemberId: string;
  now: number;
}) {
  const tx = yield* TransactionService;

  const shared = yield* tx.run(
    builder.memberAgentConversationParticipant
      .where("conversationId", "=", options.conversationId)
      .where("sharedAt", "IS NOT", null)
      .where("sharedReplyAt", "IS NOT", null),
  );

  yield* Effect.forEach(
    Array.filter(shared, ({ memberId }) => memberId !== options.actorMemberId),
    ({ id }) =>
      tx.mutate.memberAgentConversationParticipant.update({
        id,
        lastParticipatedAt: options.now,
        updatedAt: options.now,
      }),
    { discard: true },
  );
});

export const aiGenerationClientMutators = {
  createConversation: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      participantId: Schema.optional(Cuid2Schema),
      conversationType: Schema.optional(ConversationTypeSchema),
      modelProvider: ModelProviderSchema,
      modelId: Schema.String,
      reasoningEffort: Schema.optional(ReasoningEffort),
    }),
    Effect.fn("ai.createConversation.client")(function* ({
      args: {
        id,
        participantId,
        conversationType = "reintersect",
        modelProvider,
        modelId,
        reasoningEffort,
      },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(builder.memberAgentConversation.where("id", "=", id).one());

      if (existing) return;

      yield* guardAgentModel({ conversationType, modelProvider });

      yield* tx.mutate.memberAgentConversation.insert({
        id,
        memberId,
        organizationId: orgId,
        purpose: "chat",
        conversationType,
        title: "New Chat",
        modelProvider,
        modelId,
        reasoningEffort,
        ...LEGACY_CONVERSATION_INSERT_DEFAULTS,
        hasMultipleParticipants: false,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });
      yield* tx.mutate.memberAgentConversationState.insert({
        id,
        hasError: false,
        eventCount: 0,
        messageCount: 0,
        updatedAt: now,
      });

      yield* upsertParticipant({ conversationId: id, memberId, participantId, now });
    }),
  ),

  startGeneration: defineEffectMutator(
    StartGenerationArgsSchema,
    Effect.fn("ai.startGeneration.client")(function* ({
      args: {
        conversationId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        conversationType: requestedType,
        modelProvider,
        modelId,
        reasoningEffort,
        userMessage,
        attachmentIds = [],
        autoShare,
      },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(conversation, {
        onSome: () => Effect.void,
        onNone: () =>
          tx.run(builder.memberAgentConversation.where("id", "=", conversationId).one()).pipe(
            Effect.map(Option.fromNullable),
            Effect.filterOrFail(
              Option.isNone,
              () =>
                new NotAllowedException({
                  message: "You don't have access to this conversation.",
                }),
            ),
          ),
      });

      const conversationType = Option.match(conversation, {
        onNone: () => requestedType ?? "reintersect",
        onSome: (current) => current.conversationType,
      });

      yield* guardAgentLock({ conversationType, requested: requestedType });
      yield* guardAgentModel({ conversationType, modelProvider });

      yield* Option.match(conversation, {
        onNone: () =>
          Effect.gen(function* () {
            yield* tx.mutate.memberAgentConversation.insert({
              id: conversationId,
              memberId,
              organizationId: orgId,
              purpose: "chat",
              conversationType,
              title: "New Chat",
              modelProvider,
              modelId,
              reasoningEffort,
              ...LEGACY_CONVERSATION_INSERT_DEFAULTS,
              hasMultipleParticipants: false,
              lastMessageAt: now,
              createdAt: now,
              updatedAt: now,
            });
            yield* tx.mutate.memberAgentConversationState.insert({
              id: conversationId,
              generationRequestedAt: now,
              generationRequestedById: memberId,
              hasError: false,
              eventCount: 2,
              messageCount: 2,
              updatedAt: now,
            });
            yield* applyWorkspaceAutoShare({
              conversationId,
              choice: autoShare,
              ctx: { memberId, orgId },
              now,
            });
          }),
        onSome: (current) =>
          Effect.gen(function* () {
            const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

            if (isGenerationActive(state, now)) {
              return yield* new GenerationInProgressException({
                message: "A generation is already running for this conversation.",
              });
            }

            yield* updateConversationState({
              id: conversationId,
              generationRequestedAt: now,
              generationRequestedById: memberId,
              hasError: false,
              eventCount: state.eventCount + 2,
              messageCount: state.messageCount + 2,
            });
            yield* updateConversationOnSend({
              conversation: current,
              joinsAnotherMember: current.memberId !== memberId,
              model: { modelProvider, modelId, reasoningEffort },
              now,
            });
          }),
      });

      yield* upsertParticipant({ conversationId, memberId, participantId, now });
      yield* stampSharedReply({ conversationId, memberId, now });
      yield* bumpSharedParticipants({ conversationId, actorMemberId: memberId, now });
      yield* clearActivityItemOnAct({
        memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "reply",
      });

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
        sortPath: eventId,
        userMessageId: userMessage.id,
      });

      yield* upsertMessageAttachments({ userMessageId: userMessage.id, attachmentIds, now });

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
  ),

  continueGeneration: defineEffectMutator(
    ContinueGenerationArgsSchema,
    Effect.fn("ai.continueGeneration.client")(function* ({
      args: { conversationId, assistantMessageId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.flatMap(
            Option.match({
              onNone: () =>
                new NotAllowedException({
                  message: "You don't have access to this conversation.",
                }),
              onSome: Effect.succeed,
            }),
          ),
        );

      const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

      if (isGenerationActive(state, now)) {
        return yield* new GenerationInProgressException({
          message: "A generation is already running for this conversation.",
        });
      }

      const lastEvent = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("parentId", "IS", null)
          .orderBy("sortPath", "desc")
          .one(),
      );

      if (lastEvent?.assistantMessageId !== assistantMessageId) {
        return yield* new NotAllowedException({
          message: "Only the latest reply can be continued.",
        });
      }

      yield* updateConversationState({
        id: conversationId,
        generationRequestedAt: now,
        generationRequestedById: memberId,
        hasError: false,
      });
      yield* clearActivityItemOnAct({
        memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "retry",
      });
    }),
  ),

  regenerateAssistantMessage: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
    }),
    Effect.fn("ai.regenerateAssistantMessage.client")(function* ({
      args: { conversationId, assistantMessageId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* guardCapability({
        conversationType: conversation.conversationType,
        capability: "regenerate",
      });

      const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

      if (isGenerationActive(state, now)) {
        return yield* new GenerationInProgressException({
          message: "A generation is already running for this conversation.",
        });
      }

      const event = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where("assistantMessageId", "=", assistantMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const trailing = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("parentId", "IS", null)
          .where("sortPath", ">", event.sortPath)
          .related("userMessage"),
      );

      const foreignTail = trailing.some(
        ({ userMessage }) => userMessage != null && userMessage.authorId !== memberId,
      );

      if (foreignTail) {
        return yield* new NotAllowedException({
          message: "Another participant has replied after this message.",
        });
      }

      const promptEvent = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("sortPath", "<", event.sortPath)
          .where("userMessageId", "IS NOT", null)
          .orderBy("sortPath", "desc")
          .one(),
      );

      const replayFrom = promptEvent?.sortPath ?? event.sortPath;

      if (yield* hasCompletedCompactionAfter(conversationId, replayFrom)) {
        return yield* compactedAfterError();
      }

      yield* deleteTurnTranscript({ eventId: event.id, messageId: assistantMessageId });
      yield* tx.mutate.memberAgentConversationEvent.delete({ id: event.id });
      yield* tx.mutate.memberAgentConversationAssistantMessage.delete({ id: assistantMessageId });

      yield* updateConversationState({
        id: conversationId,
        eventCount: Math.max(0, state.eventCount - 1),
        messageCount: Math.max(0, state.messageCount - 1),
      });
      yield* clearActivityItemOnAct({
        memberId,
        subjectKey: activitySubjectKey("agentChat", conversationId),
        act: "retry",
      });
    }),
  ),

  editUserMessage: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      userMessageId: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("ai.editUserMessage.client")(function* ({
      args: { conversationId, userMessageId, content },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* guardCapability({
        conversationType: conversation.conversationType,
        capability: "edit",
      });

      const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

      if (isGenerationActive(state, now)) {
        return yield* new GenerationInProgressException({
          message: "A generation is already running for this conversation.",
        });
      }

      const message = yield* tx
        .run(
          builder.memberAgentConversationUserMessage
            .where("id", "=", userMessageId)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (message.authorId !== memberId) {
        return yield* new NotAllowedException({
          message: "Only the author can edit this message.",
        });
      }

      const event = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where("userMessageId", "=", userMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const trailing = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("parentId", "IS", null)
          .where("sortPath", ">", event.sortPath)
          .related("userMessage")
          .related("systemEvent"),
      );

      const foreignTail = trailing.some(
        ({ userMessage }) => userMessage != null && userMessage.authorId !== memberId,
      );

      if (foreignTail) {
        return yield* new NotAllowedException({
          message: "Another participant has replied after this message.",
        });
      }

      if (pipe(trailing, Array.some(isCompletedCompaction))) {
        return yield* compactedAfterError();
      }

      yield* tx.mutate.memberAgentConversationUserMessage.update({
        id: userMessageId,
        content,
        updatedAt: now,
      });

      yield* Effect.forEach(trailing, (trailingEvent) =>
        Effect.gen(function* () {
          yield* tx.mutate.memberAgentConversationEvent.delete({ id: trailingEvent.id });

          if (trailingEvent.assistantMessageId) {
            yield* deleteTurnTranscript({
              eventId: trailingEvent.id,
              messageId: trailingEvent.assistantMessageId,
            });
            yield* tx.mutate.memberAgentConversationAssistantMessage.delete({
              id: trailingEvent.assistantMessageId,
            });
          }

          if (trailingEvent.systemEventId) {
            yield* tx.mutate.memberAgentConversationSystemEvent.delete({
              id: trailingEvent.systemEventId,
            });
          }

          if (trailingEvent.userMessageId) {
            yield* tx.mutate.memberAgentConversationUserMessage.delete({
              id: trailingEvent.userMessageId,
            });
          }
        }),
      );

      const removedMessages = trailing.filter(
        ({ assistantMessageId, userMessageId: trailingUserMessageId }) =>
          Boolean(assistantMessageId) || Boolean(trailingUserMessageId),
      ).length;

      yield* updateConversationState({
        id: conversationId,
        eventCount: Math.max(0, state.eventCount - trailing.length),
        messageCount: Math.max(0, state.messageCount - removedMessages),
      });
    }),
  ),
};
