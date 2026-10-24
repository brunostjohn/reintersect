import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsProductSchema, CurrentProduct } from "@reintersect/effect/product";
import {
  AnalyticsService,
  CredentialOwner,
  captureFirstForeignTurn,
  S3Service,
  validateModelSelection,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { writableAgentConversationById } from "@reintersect/zero/helpers";
import {
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiClientMutators,
  EnqueueMessageArgsSchema,
  ensureConversationState,
  guardAgentModel,
  guardCapability,
  insertSteerRows,
  isGenerationActive,
  pendingAssistantTurn,
  RemoveQueuedMessageArgsSchema,
  ResumeQueueArgsSchema,
  SendQueuedMessageNowArgsSchema,
  SteerGenerationArgsSchema,
  updateConversationOnSend,
  updateConversationState,
  upsertParticipant,
  upsertTranscriptRows,
} from "@reintersect/zero/mutations";
import { acquireGenerationLock, withScheduleRollback } from "@reintersect/zero/server";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";
import { commitMessageAttachments, finalizedAttachments } from "./attachments.ts";
import { AttachableUserContentSchema, requiresContentOrAttachments } from "./contentSchemas.ts";
import { aiGenerationServerMutators } from "./generation.ts";

const QUEUE_DRAIN_SAFETY_DELAY = Duration.seconds(5);

export const deferQueueDrainSafetyNet = Effect.fn("ai.queue.deferDrainSafetyNet")(function* (
  conversationId: string,
  idempotencyKey: string,
) {
  const scheduleJob = yield* BackgroundJobs;

  yield* defer(
    scheduleJob("drain-queued-messages", {
      payload: { conversationId },
      idempotencyKey,
      delay: Duration.toMillis(QUEUE_DRAIN_SAFETY_DELAY),
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
    }),
  );
});

const writableConversation = Effect.fn("ai.queue.writableConversation.server")(function* (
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

const guardNewUserMessage = Effect.fn("ai.queue.guardNewUserMessage")(function* (
  userMessageId: string,
  conversationId: string,
) {
  const tx = yield* TransactionService;

  const existing = yield* tx
    .run(builder.memberAgentConversationUserMessage.where("id", "=", userMessageId).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(existing, {
    onNone: () => Effect.void,
    onSome: (message) =>
      new NotAllowedException({
        message:
          message.conversationId === conversationId
            ? "This message has already been sent."
            : "This message belongs to another conversation.",
      }),
  });
});

export const clampedNextSortPath = Effect.fn("ai.queue.clampedNextSortPath")(function* (
  conversationId: string,
  candidate: string,
  now: number,
) {
  const tx = yield* TransactionService;

  const lastEvent = yield* tx
    .run(
      builder.memberAgentConversationEvent
        .where("conversationId", "=", conversationId)
        .orderBy("sortPath", "desc")
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  return clampSortPath({
    candidate,
    lastSortPath: Option.match(lastEvent, {
      onNone: () => null,
      onSome: ({ sortPath }) => sortPath,
    }),
    nowMs: now,
  });
});

interface OrphanedAttachmentOptions {
  readonly attachmentIds: readonly string[];
  readonly memberId: string;
}

const deleteOrphanedAttachments = Effect.fn("ai.queue.deleteOrphanedAttachments")(function* ({
  attachmentIds,
  memberId,
}: OrphanedAttachmentOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  if (attachmentIds.length === 0) return;

  const files = yield* db.fileUpload.findMany({
    where: {
      id: { in: [...attachmentIds] },
      memberId,
      agentConversationAttachment: { is: null },
    },
    select: { id: true, objectUrl: true },
  });

  yield* Effect.forEach(
    files,
    (file) =>
      s3
        .deleteAgentAttachment(file.objectUrl)
        .pipe(Effect.andThen(db.fileUpload.delete({ where: { id: file.id } })), Effect.ignore),
    { discard: true },
  );
});

export const aiQueueServerMutators = {
  enqueueMessage: defineServerEffectMutator(
    Schema.Struct({
      ...EnqueueMessageArgsSchema.fields,
      content: AttachableUserContentSchema,
    }).pipe(Schema.filter(requiresContentOrAttachments)),
    Effect.fn("ai.enqueueMessage.server")(function* ({
      args: { conversationId, id, content, position, participantId, attachmentIds },
      ctx,
    }) {
      yield* aiClientMutators.enqueueMessage.effect({
        args: { conversationId, id, content, position, participantId, attachmentIds },
        ctx,
      });

      yield* finalizedAttachments({
        attachmentIds: attachmentIds ?? [],
        conversationId,
        orgId: ctx.orgId,
        ownerId: ctx.memberId,
        userMessageId: id,
      });

      yield* deferQueueDrainSafetyNet(conversationId, `enqueue-${id}`);
    }),
  ),

  removeQueuedMessage: defineServerEffectMutator(
    RemoveQueuedMessageArgsSchema,
    Effect.fn("ai.removeQueuedMessage.server")(function* ({ args: { conversationId, id }, ctx }) {
      const tx = yield* TransactionService;

      const removable = yield* tx
        .run(
          builder.memberAgentConversationQueuedMessage
            .where("id", "=", id)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.map(Option.filter(({ status }) => status === "Pending")),
        );

      yield* aiClientMutators.removeQueuedMessage.effect({ args: { conversationId, id }, ctx });

      const stillPresent = yield* tx
        .run(
          builder.memberAgentConversationQueuedMessage
            .where("id", "=", id)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(
        Option.filter(removable, () => Option.isNone(stillPresent)),
        (row) =>
          defer(
            deleteOrphanedAttachments({
              attachmentIds: row.attachmentIds,
              memberId: row.authorId,
            }).pipe(Effect.ignore),
          ),
      );
    }),
  ),

  resumeQueue: defineServerEffectMutator(
    ResumeQueueArgsSchema,
    Effect.fn("ai.resumeQueue.server")(function* ({ args: { conversationId }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* aiClientMutators.resumeQueue.effect({ args: { conversationId }, ctx });

      yield* deferQueueDrainSafetyNet(conversationId, `resume-${conversationId}`);

      yield* defer(
        analytics
          .sessionFromCtx(ctx)
          .capture("agent_queue_resumed", { conversation_id: conversationId }),
      );
    }),
  ),

  steerGeneration: defineServerEffectMutator(
    Schema.Struct({
      ...SteerGenerationArgsSchema.fields,
      userMessage: Schema.Struct({
        id: Schema.String,
        content: AttachableUserContentSchema,
      }),
    }).pipe(
      Schema.filter(({ userMessage, attachmentIds }) =>
        requiresContentOrAttachments({ content: userMessage.content, attachmentIds }),
      ),
    ),
    Effect.fn("ai.steerGeneration.server")(function* ({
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
        attachmentIds = [],
        queueRowId,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.annotateCurrentSpan({
        "chat.stream_id": streamId,
        "gen_ai.conversation.id": conversationId,
      });

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      const conversation = yield* writableConversation(conversationId, ctx.memberId);
      const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

      yield* Effect.if(isGenerationActive(state, now), {
        onTrue: () =>
          Effect.gen(function* () {
            yield* guardCapability({
              conversationType: conversation.conversationType,
              capability: "steer",
            });
            yield* guardNewUserMessage(userMessage.id, conversationId);

            const sortPath = yield* clampedNextSortPath(conversationId, eventId, now);

            yield* insertSteerRows({
              conversationId,
              memberId: ctx.memberId,
              queueRowId,
              eventId,
              sortPath,
              userMessage,
              participantId,
              conversation,
              now,
            });

            yield* commitMessageAttachments({
              conversationId,
              userMessageId: userMessage.id,
              attachmentIds,
              ownerId: ctx.memberId,
              now,
              ctx,
            });

            yield* defer(
              captureFirstForeignTurn({
                conversationId,
                ownerMemberId: conversation.memberId,
                organizationId: ctx.orgId,
                userMessageId: userMessage.id,
              }),
            );

            yield* deferQueueDrainSafetyNet(conversationId, `steer-${queueRowId}`);
          }),
        onFalse: () =>
          aiGenerationServerMutators.startGeneration.effect({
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

  sendQueuedMessageNow: defineServerEffectMutator(
    SendQueuedMessageNowArgsSchema,
    Effect.fn("ai.sendQueuedMessageNow.server")(function* ({
      args: {
        conversationId,
        queuedMessageId,
        userMessageId,
        streamId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        modelProvider,
        modelId,
        reasoningEffort,
      },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;
      const scheduleJob = yield* BackgroundJobs;
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.annotateCurrentSpan({
        "chat.stream_id": streamId,
        "gen_ai.conversation.id": conversationId,
      });

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      const conversation = yield* writableConversation(conversationId, memberId);
      const state = yield* ensureConversationState(conversationId).pipe(Effect.flatten);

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
        Effect.if(isGenerationActive(state, now), {
          onTrue: () =>
            Effect.gen(function* () {
              yield* guardCapability({
                conversationType: conversation.conversationType,
                capability: "steer",
              });
              yield* guardNewUserMessage(userMessageId, conversationId);

              const sortPath = yield* clampedNextSortPath(conversationId, eventId, now);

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
                sortPath,
                userMessageId,
              });

              yield* commitMessageAttachments({
                conversationId,
                userMessageId,
                attachmentIds: queued.attachmentIds,
                ownerId: queued.authorId,
                now,
                ctx: { memberId, orgId, userId },
              });

              yield* tx.mutate.memberAgentConversationQueuedMessage.update({
                id: queuedMessageId,
                kind: "Steer",
                eventId,
                updatedAt: now,
              });

              yield* updateConversationState({
                id: conversationId,
                eventCount: state.eventCount + 1,
                messageCount: state.messageCount + 1,
              });
              yield* updateConversationOnSend({
                conversation,
                joinsAnotherMember: queued.authorId !== conversation.memberId,
                now,
              });

              yield* defer(
                captureFirstForeignTurn({
                  conversationId,
                  ownerMemberId: conversation.memberId,
                  organizationId: orgId,
                  userMessageId,
                }),
              );

              yield* deferQueueDrainSafetyNet(conversationId, `sendnow-${queuedMessageId}`);
            }),
          onFalse: () =>
            Effect.gen(function* () {
              yield* guardAgentModel({
                conversationType: conversation.conversationType,
                modelProvider,
              });
              yield* validateModelSelection({
                modelProvider,
                owner: CredentialOwner.User({ userId }),
                modelId,
                reasoningEffort,
              }).pipe(
                Effect.catchTags({
                  ModelCredentialsMissingError: () =>
                    new NotAllowedException({
                      message: "Connect this model provider before sending.",
                    }),
                  ModelNotAvailableError: () =>
                    new NotAllowedException({
                      message: "This model isn't available on your subscription.",
                    }),
                  ReasoningEffortUnsupportedError: () =>
                    new NotAllowedException({
                      message: "This model doesn't support the selected reasoning effort.",
                    }),
                }),
              );

              yield* guardNewUserMessage(userMessageId, conversationId);

              const sortPath = yield* clampedNextSortPath(conversationId, eventId, now);

              yield* tx.mutate.memberAgentConversationQueuedMessage.update({
                id: queuedMessageId,
                status: "Consumed",
                consumedAt: now,
                updatedAt: now,
              });

              yield* updateConversationState({
                id: conversationId,
                generationRequestedAt: now,
                generationRequestedById: memberId,
                hasError: false,
                queuePausedAt: null,
                eventCount: state.eventCount + 2,
                messageCount: state.messageCount + 2,
              });
              yield* updateConversationOnSend({
                conversation,
                joinsAnotherMember:
                  queued.authorId !== conversation.memberId || conversation.memberId !== memberId,
                model: { modelProvider, modelId, reasoningEffort },
                now,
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
                sortPath,
                userMessageId,
              });

              yield* commitMessageAttachments({
                conversationId,
                userMessageId,
                attachmentIds: queued.attachmentIds,
                ownerId: queued.authorId,
                now,
                ctx: { memberId, orgId, userId },
              });

              const assistantSortPath = clampSortPath({
                candidate: assistantEventId,
                lastSortPath: sortPath,
                nowMs: now,
              });
              const pending = pendingAssistantTurn({
                conversationId,
                messageId: assistantMessageId,
                parentEvent: { id: assistantEventId, sortPath: assistantSortPath },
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
                sortPath: assistantSortPath,
                assistantMessageId,
              });

              yield* upsertTranscriptRows({ rows: pending.rows, now });

              const content = yield* Schema.decodeUnknown(AttachableUserContentSchema)(
                queued.content,
              ).pipe(
                Effect.catchTag(
                  "ParseError",
                  () =>
                    new NotAllowedException({
                      message: "This queued message can no longer be sent.",
                    }),
                ),
              );

              const unlockId = yield* acquireGenerationLock(conversationId);

              yield* defer(
                withScheduleRollback(
                  scheduleJob("run-generation", {
                    idempotencyKey: streamId,
                    payload: {
                      memberId,
                      newUiMessage: {
                        id: userMessageId,
                        role: "user" as const,
                        parts: [{ type: "data-userContent" as const, data: content }],
                      },
                      chatId: conversationId,
                      conversationType: conversation.conversationType,
                      modelProvider,
                      modelId,
                      streamId,
                      eventId,
                      reasoningEffort,
                      unlockId,
                      assistantMessageId,
                      assistantEventId,
                    },
                  }),
                  { conversationId, unlockId },
                ),
              );
            }),
        }).pipe(
          Effect.locally(
            CurrentProduct,
            Schema.decodeUnknownOption(AnalyticsProductSchema)(queued.product).pipe(
              Option.getOrElse(() => "unknown" as const),
            ),
          ),
        ),
      );
    }),
  ),
};
