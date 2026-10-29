import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs, memoryEditDeduplication } from "@reintersect/background-jobs";
import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ConversationTypeSchema,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CredentialOwner,
  validateModelSelection,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  GenerationInProgressException,
  NotAllowedException,
} from "@reintersect/zero/effect/errors";
import {
  LEGACY_CONVERSATION_INSERT_DEFAULTS,
  writableAgentConversationById,
} from "@reintersect/zero/helpers";
import {
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiClientMutators,
  applyWorkspaceAutoShare,
  bumpSharedParticipants,
  ContinueGenerationArgsSchema,
  ensureConversationState,
  guardAgentLock,
  guardAgentModel,
  isGenerationActive,
  pendingAssistantTurn,
  replyAgentChatActivity,
  StartGenerationArgsSchema,
  stampSharedReply,
  updateConversationOnSend,
  updateConversationState,
  upsertTranscriptRows,
} from "@reintersect/zero/mutations";
import { acquireGenerationLock, withScheduleRollback } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { publishStoryAccessChange } from "#collab/auth/publish";
import {
  deferEvidencePurge,
  editedTurnEvidenceRefs,
  regeneratedTurnEvidenceRefs,
} from "#mutations/server/stories/evidencePurge";
import { defineServerEffectMutator } from "#zero/effect/server";
import { guardAgentRollout } from "./agentRollout.ts";
import { commitMessageAttachments } from "./attachments.ts";
import {
  AgentUserContentSchema,
  AttachableUserContentSchema,
  requiresContentOrAttachments,
} from "./contentSchemas.ts";

const validateSelectableModel = (options: Parameters<typeof validateModelSelection>[0]) =>
  validateModelSelection(options).pipe(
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

export const aiGenerationServerMutators = {
  createConversation: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      participantId: Schema.optional(Cuid2Schema),
      conversationType: Schema.optional(ConversationTypeSchema),
      modelProvider: ModelProviderSchema,
      modelId: Schema.String,
      reasoningEffort: Schema.optional(ReasoningEffort),
    }),
    Effect.fn("ai.createConversation.server")(function* ({
      args: {
        id,
        participantId,
        conversationType = "reintersect",
        modelProvider,
        modelId,
        reasoningEffort,
      },
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx
        .run(builder.memberAgentConversation.where("id", "=", id).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onNone: () =>
          Effect.gen(function* () {
            yield* guardAgentModel({ conversationType, modelProvider });
            yield* guardAgentRollout({ conversationType, orgId, userId });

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

            yield* tx.mutate.memberAgentConversationParticipant.insert({
              id: participantId ?? createId(),
              memberId,
              conversationId: id,
              lastParticipatedAt: now,
              createdAt: now,
              updatedAt: now,
            });
          }),
        onSome: (conversation) =>
          Effect.succeed(conversation).pipe(
            Effect.filterOrFail(
              (owned) => owned.memberId === memberId,
              () =>
                new NotAllowedException({
                  message: "This conversation belongs to another member.",
                }),
            ),
            Effect.asVoid,
          ),
      });
    }),
  ),

  startGeneration: defineServerEffectMutator(
    Schema.Struct({
      ...StartGenerationArgsSchema.fields,
      userMessage: Schema.Struct({
        id: Cuid2Schema,
        content: AttachableUserContentSchema,
      }),
    }).pipe(
      Schema.filter(({ userMessage, attachmentIds }) =>
        requiresContentOrAttachments({ content: userMessage.content, attachmentIds }),
      ),
    ),
    Effect.fn("ai.startGeneration.server")(function* ({
      args: {
        conversationId,
        streamId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        conversationType: requestedType,
        modelProvider,
        modelId,
        reasoningEffort,
        posthogSessionId,
        userMessage,
        attachmentIds = [],
        autoShare,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const scheduleJob = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;
      const now = yield* Clock.currentTimeMillis;

      const { memberId, orgId, userId } = ctx;

      yield* Effect.annotateCurrentSpan({
        "chat.stream_id": streamId,
        "gen_ai.conversation.id": conversationId,
        "gen_ai.provider.name": modelProvider,
        "gen_ai.request.model": modelId,
      });

      const stagedEvents = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "IN", [eventId, assistantEventId]),
      );

      if (Array.some(stagedEvents, (event) => event.id === eventId)) return;

      const stagedAssistantEvent = Array.findFirst(
        stagedEvents,
        (event) => event.id === assistantEventId,
      );

      yield* validateSelectableModel({
        modelProvider,
        owner: CredentialOwner.User({ userId }),
        modelId,
        reasoningEffort,
      });

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation)
            .related("participants", (participation) =>
              participation.where("memberId", "=", memberId).one(),
            )
            .related("events", (event) =>
              event.where("parentId", "IS", null).orderBy("sortPath", "desc").one(),
            )
            .one(),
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

      const autoShareOutcome = yield* Option.match(conversation, {
        onNone: () =>
          Effect.gen(function* () {
            yield* guardAgentRollout({ conversationType, orgId, userId });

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

            return yield* applyWorkspaceAutoShare({
              conversationId,
              choice: autoShare,
              ctx,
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

            return Option.none();
          }),
      });

      const participant = Option.flatMapNullable(conversation, ({ participants }) => participants);

      yield* Option.match(participant, {
        onSome: ({ id }) =>
          tx.mutate.memberAgentConversationParticipant.update({
            id,
            lastParticipatedAt: now,
            updatedAt: now,
          }),
        onNone: () =>
          tx.mutate.memberAgentConversationParticipant.insert({
            id: participantId ?? createId(),
            memberId,
            conversationId,
            lastParticipatedAt: now,
            createdAt: now,
            updatedAt: now,
          }),
      });

      yield* stampSharedReply({ conversationId, memberId, now });
      yield* bumpSharedParticipants({ conversationId, actorMemberId: memberId, now });
      yield* replyAgentChatActivity({ memberId, conversationId });

      const existingMessage = yield* tx
        .run(builder.memberAgentConversationUserMessage.where("id", "=", userMessage.id).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existingMessage, {
        onNone: () =>
          tx.mutate.memberAgentConversationUserMessage.insert({
            id: userMessage.id,
            conversationId,
            authorId: memberId,
            content: userMessage.content,
            schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (message) =>
          new NotAllowedException({
            message:
              message.conversationId === conversationId
                ? "This message has already been sent."
                : "This message belongs to another conversation.",
          }),
      });

      yield* commitMessageAttachments({
        conversationId,
        userMessageId: userMessage.id,
        attachmentIds,
        ownerId: memberId,
        now,
        ctx: { memberId, orgId, userId },
      });

      const lastEvent = Option.flatMapNullable(conversation, ({ events }) => events);

      const userSortPath = clampSortPath({
        candidate: eventId,
        lastSortPath: Option.match(lastEvent, {
          onNone: () => null,
          onSome: ({ sortPath }) => sortPath,
        }),
        nowMs: now,
      });

      yield* tx.mutate.memberAgentConversationEvent.upsert({
        id: eventId,
        conversationId,
        sortPath: userSortPath,
        userMessageId: userMessage.id,
      });

      yield* tx
        .run(
          builder.memberAgentConversationAssistantMessage
            .where("id", "=", assistantMessageId)
            .one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.filterOrFail(
            Option.match({
              onNone: () => true,
              onSome: (existing) => existing.conversationId === conversationId,
            }),
            () =>
              new NotAllowedException({
                message: "This message belongs to another conversation.",
              }),
          ),
        );

      const assistantSortPath = clampSortPath({
        candidate: assistantEventId,
        lastSortPath: userSortPath,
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

      yield* Effect.succeed(stagedAssistantEvent).pipe(
        Effect.filterOrFail(
          Option.match({
            onNone: () => true,
            onSome: (existing) => existing.conversationId === conversationId,
          }),
          () =>
            new NotAllowedException({
              message: "This event belongs to another conversation.",
            }),
        ),
      );

      yield* tx.mutate.memberAgentConversationEvent.upsert({
        id: assistantEventId,
        conversationId,
        sortPath: assistantSortPath,
        assistantMessageId,
      });

      yield* upsertTranscriptRows({ rows: pending.rows, now });

      const unlockId = yield* acquireGenerationLock(conversationId);

      yield* defer(
        withScheduleRollback(
          scheduleJob("run-generation", {
            idempotencyKey: streamId,
            payload: {
              memberId,
              newUiMessage: {
                id: userMessage.id,
                role: "user" as const,
                parts: [{ type: "data-userContent" as const, data: userMessage.content }],
              },
              chatId: conversationId,
              conversationType,
              modelProvider,
              modelId,
              streamId,
              eventId,
              reasoningEffort,
              unlockId,
              assistantMessageId,
              assistantEventId,
              posthogSessionId,
            },
          }),
          { conversationId, unlockId },
        ),
      );

      yield* Option.match(autoShareOutcome, {
        onNone: () => Effect.void,
        onSome: ({ circleId, shared }) => {
          const session = analytics.sessionFromCtx(ctx, { circleId });
          const properties = { conversation_id: conversationId, target_circle_id: circleId };

          return Effect.if(shared, {
            onTrue: () =>
              session.capture("agent_conversation_shared_with_circle", {
                ...properties,
                origin: "auto_share",
              }),
            onFalse: () => session.capture("agent_conversation_kept_private", properties),
          }).pipe(defer);
        },
      });

      yield* publishStoryAccessChange({
        _tag: "agentChat",
        agentConversationId: conversationId,
      }).pipe(
        defer,
        Effect.when(() => Option.exists(autoShareOutcome, ({ shared }) => shared)),
      );
    }),
  ),

  continueGeneration: defineServerEffectMutator(
    ContinueGenerationArgsSchema,
    Effect.fn("ai.continueGeneration.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const scheduleJob = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const { conversationId, assistantMessageId, streamId, posthogSessionId } = args;

      yield* Effect.annotateCurrentSpan({
        "chat.stream_id": streamId,
        "gen_ai.conversation.id": conversationId,
      });

      yield* aiClientMutators.continueGeneration.effect({ args, ctx });

      const conversation = yield* tx
        .run(builder.memberAgentConversation.where("id", "=", conversationId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const model = yield* Option.match(
        Option.all({
          modelProvider: Option.fromNullable(conversation.modelProvider),
          modelId: Option.fromNullable(conversation.modelId),
        }),
        {
          onNone: () =>
            new NotAllowedException({ message: "Pick a model before continuing this reply." }),
          onSome: Effect.succeed,
        },
      );
      const reasoningEffort = conversation.reasoningEffort ?? undefined;

      yield* validateSelectableModel({
        ...model,
        owner: CredentialOwner.User({ userId: ctx.userId }),
        reasoningEffort,
      });

      const unlockId = yield* acquireGenerationLock(conversationId);

      yield* defer(
        withScheduleRollback(
          scheduleJob("run-generation", {
            idempotencyKey: streamId,
            payload: {
              memberId: ctx.memberId,
              chatId: conversationId,
              conversationType: conversation.conversationType,
              ...model,
              reasoningEffort,
              streamId,
              unlockId,
              posthogSessionId,
            },
          }),
          { conversationId, unlockId },
        ),
      );

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_reply_continued", {
          conversation_id: conversationId,
          message_id: assistantMessageId,
        }),
      );
    }),
  ),

  regenerateAssistantMessage: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
    }),
    Effect.fn("ai.regenerateAssistantMessage.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const storyRefs = yield* regeneratedTurnEvidenceRefs({
        conversationId: args.conversationId,
        assistantMessageId: args.assistantMessageId,
      });

      yield* aiClientMutators.regenerateAssistantMessage.effect({ args, ctx });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_regenerated", {
          conversation_id: args.conversationId,
          message_id: args.assistantMessageId,
        }),
      );
      yield* deferEvidencePurge({ organizationId: ctx.orgId, refs: storyRefs });
    }),
  ),

  editUserMessage: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      userMessageId: Cuid2Schema,
      content: AgentUserContentSchema,
    }),
    Effect.fn("ai.editUserMessage.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const storyRefs = yield* editedTurnEvidenceRefs({
        conversationId: args.conversationId,
        userMessageId: args.userMessageId,
      });

      yield* aiClientMutators.editUserMessage.effect({ args, ctx });

      const schedule = yield* BackgroundJobs;
      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        schedule("re-extract-edited-message", {
          payload: { conversationId: args.conversationId, userMessageId: args.userMessageId },
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          deduplication: memoryEditDeduplication(args.conversationId, args.userMessageId),
        }),
      );

      yield* defer(
        session.capture("agent_message_edited", {
          conversation_id: args.conversationId,
          message_id: args.userMessageId,
        }),
      );
      yield* deferEvidencePurge({ organizationId: ctx.orgId, refs: storyRefs });
    }),
  ),
};
