import type { AgentTurnResult } from "@reintersect/effect/services";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { DeclarationSegmentResult } from "#ai/executeDeclaration";
import type { CreateAgentOptions } from "#ai/index";
import type { AgentTurnMemoryRecord } from "#ai/tools/conversationContext";
import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import {
  ConversationTypeSchema,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import {
  AiObservability,
  AnalyticsService,
  publishGenerationTrace,
  RedisClientService,
  UserModelCredentials,
} from "@reintersect/effect/services";
import {
  Array,
  Cause,
  Clock,
  Duration,
  Effect,
  Exit,
  Fiber,
  Match,
  Number,
  Option,
  pipe,
  Ref,
  Schema,
} from "effect";
import { ClientToolResultSchema } from "#ai/clientTools/index";
import { trackGenerationHeartbeat } from "#ai/generationHeartbeat";
import { finishMismatchedAgentTurn } from "#ai/harness/mismatchedAgentTurn";
import { harnessTurnPrompt, runHarnessAgent } from "#ai/harness/runHarnessAgent";
import {
  agentTurnInput,
  agentTurnTraceInit,
  agentTurnTrigger,
  compileAgentPrompt,
  createTitle,
  loadAgentPromptContext,
  needsGeneratedTitle,
  runAgent,
  upsertChatAndGetMessages,
  validateOptions,
} from "#ai/index";
import { recordedTaskOutcome } from "#ai/taskOutcome";
import {
  EMPTY_AGENT_TURN_MEMORY_RECORD,
  memoryReinforcements,
} from "#ai/tools/conversationContext";
import { clearCompletedTodos } from "#ai/tools/todoState";
import { turnFailure } from "#ai/turnResult";
import { scheduleRunFinished } from "#circleChat/status/runs";
import {
  directRunPrompt,
  directRunPromptContext,
  resolveDirectRun,
} from "#dmExtras/agent/runScope";
import {
  consumeAgentTaskContinuations,
  releaseAgentTaskContinuations,
} from "#exports/services/agentTaskContinuations";
import { touchCodingSandboxTurn } from "#exports/services/codingRuntime";
import {
  consumeQueuedMessage,
  releaseQueuedMessage,
  settleClaimedSteers,
  settleQueuedMessageAfterFailure,
} from "#exports/services/messageQueue";
import { Notifications } from "#exports/services/notifications";
import { scheduleAgentMessagesSyncForTurn } from "#jobs/meilisearch/syncAgentConversationMessagesToMeilisearch";
import { continuationHasNewContext, skipContinuation } from "#jobs/runGenerationContinuation";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { memoryEnabled } from "#memory/flag";
import { MemoryScheduling } from "#memory/scheduling";
import { AGENT_ATTENTION_NOTIFICATION_DELAY, loadTaskOutcome } from "#notifications/agentAttention";
import { NotificationKeys } from "#notifications/utils";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { MarketingScheduling } from "#services/marketingScheduling";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";

const POSTHOG_SESSION_ID_MAX_LENGTH = 128;

const UNSTARTED_REPLY = { persistedParts: 0, completedAt: null } as const;

export const memoryTurnCounters = (record: AgentTurnMemoryRecord) => ({
  memory_injected_count: record.injectedIds.length,
  memory_searched_count: record.searchedIds.length,
  memory_remembered_count: record.rememberedIds.length,
  memory_contradiction: record.extras.contradiction,
  memory_last_time: record.extras.lastTime,
  memory_people_count: record.extras.peopleCount,
});

interface ScheduleMemoryReinforcementsOptions {
  readonly chatId: string;
  readonly organizationId: string;
  readonly record: AgentTurnMemoryRecord;
  readonly streamId: string;
  readonly usedAtMillis: number;
}

export const scheduleMemoryReinforcements = Effect.fn("jobs.runGeneration.reinforceMemory")(
  function* ({
    chatId,
    organizationId,
    record,
    streamId,
    usedAtMillis,
  }: ScheduleMemoryReinforcementsOptions) {
    const memoryScheduling = yield* MemoryScheduling;

    return yield* Effect.forEach(
      memoryReinforcements(record),
      ({ memoryIds, reason }) =>
        memoryScheduling
          .scheduleMemoryReinforcement({
            memoryIds,
            organizationId,
            reason,
            streamId,
            usedAtMillis,
          })
          .pipe(Effect.as(memoryIds.length)),
      { concurrency: 1 },
    ).pipe(
      Effect.map(Number.sumAll),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to schedule memory reinforcement", { cause, chatId }).pipe(
          Effect.as(0),
        ),
      ),
    );
  },
);

const LIFECYCLE_RELEASE_TIMEOUT = Duration.seconds(5);

interface ReleaseGenerationRowOptions {
  readonly chatId: string;
  readonly streamId: string;
  readonly cancelled: boolean;
  readonly failed: boolean;
  readonly at: number;
  readonly respondedById?: string;
}

const releaseGenerationRow = Effect.fn("jobs.runGeneration.releaseRow")(function* ({
  chatId,
  streamId,
  cancelled,
  failed,
  at,
  respondedById,
}: ReleaseGenerationRowOptions) {
  const db = yield* PrismaService;

  const released = yield* updateConversationState({
    conversationId: chatId,
    where: { ongoingStreamId: streamId },
    data: {
      ongoingStreamId: null,
      generationRequestedAt: null,
      queuePausedAt: cancelled || failed ? new Date(at) : null,
      ...(failed && { hasError: true }),
    },
  }).pipe(Effect.timeout(LIFECYCLE_RELEASE_TIMEOUT));

  yield* db.memberAgentConversation
    .update({
      select: { id: true },
      where: { id: chatId },
      data: {
        ...((cancelled || failed) && { lastMessageAt: new Date(at) }),
        ...(!cancelled &&
          respondedById !== undefined && {
            lastRespondedAt: new Date(at),
            lastRespondedById: respondedById,
          }),
      },
    })
    .pipe(
      Effect.timeout(LIFECYCLE_RELEASE_TIMEOUT),
      Effect.when(() => released === 1 && (cancelled || failed || respondedById !== undefined)),
    );
});

export const RunGeneration = createJob({
  id: "run-generation",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    memberId: Schema.String,
    newUiMessage: Schema.optional(ValidUIMessage<AgentUIMessage>()),
    continuationTaskIds: Schema.optional(Schema.Array(Schema.String).pipe(Schema.minItems(1))),
    continuationRequestedAt: Schema.optional(Schema.Date),
    initiationId: Schema.optional(Schema.String),
    queuedMessageId: Schema.optional(Schema.String),
    chatId: Schema.String,
    conversationType: ConversationTypeSchema,
    modelProvider: ModelProviderSchema,
    modelId: Schema.String,
    streamId: Schema.String,
    eventId: Schema.optional(UlidSchema),
    reasoningEffort: Schema.optional(ReasoningEffort),
    unlockId: Schema.String,
    assistantMessageId: Schema.optional(Cuid2Schema),
    assistantEventId: Schema.optional(UlidSchema),
    clientToolResult: Schema.optional(ClientToolResultSchema),
    posthogSessionId: Schema.optional(
      Schema.String.pipe(Schema.maxLength(POSTHOG_SESSION_ID_MAX_LENGTH)),
    ),
  }),
  run: Effect.fn("jobs.runGeneration")(function* ({
    memberId,
    newUiMessage,
    modelProvider,
    chatId,
    conversationType,
    modelId,
    streamId,
    eventId,
    reasoningEffort,
    unlockId,
    assistantMessageId,
    clientToolResult,
    posthogSessionId,
    continuationTaskIds,
    continuationRequestedAt,
    initiationId,
    queuedMessageId,
  }) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const notify = yield* Notifications;
    const observability = yield* AiObservability;
    const analytics = yield* AnalyticsService;
    const codingRuntimeScheduling = yield* CodingRuntimeScheduling;
    const queuedMessageScheduling = yield* QueuedMessageScheduling;
    const marketing = yield* MarketingScheduling;
    const memoryScheduling = yield* MemoryScheduling;

    const turnStartedAt = yield* Clock.currentTimeMillis;
    const turnTrigger = agentTurnTrigger({
      clientToolResult,
      queuedMessageId,
      continuationTaskIds,
      initiationId,
    });

    yield* Effect.addFinalizer((exit) =>
      releaseAgentTaskContinuations({ taskIds: continuationTaskIds!, claimId: streamId }).pipe(
        Effect.when(() => Exit.isFailure(exit)),
        Effect.ignore,
      ),
    ).pipe(Effect.when(() => continuationTaskIds !== undefined));

    yield* Effect.addFinalizer((exit) =>
      settleQueuedMessageAfterFailure(queuedMessageId!, streamId).pipe(
        Effect.when(() => Exit.isFailure(exit)),
        Effect.ignore,
      ),
    ).pipe(Effect.when(() => queuedMessageId !== undefined));

    yield* Effect.addFinalizer((exit) =>
      settleClaimedSteers(chatId, streamId, "consume").pipe(
        Effect.when(() => Exit.isFailure(exit)),
        Effect.ignore,
      ),
    );

    yield* Effect.addFinalizer(() =>
      codingRuntimeScheduling.scheduleContinuations(chatId).pipe(Effect.ignore),
    );

    const continuationRepositoryIds = yield* Option.match(
      Option.fromNullable(continuationTaskIds),
      {
        onNone: () => Effect.succeed<ReadonlyArray<string>>([]),
        onSome: (taskIds) =>
          db.memberAgentConversationTask
            .findMany({
              where: { id: { in: [...taskIds] } },
              select: { repository: { select: { githubRepositoryId: true } } },
            })
            .pipe(
              Effect.map((tasks) =>
                pipe(
                  tasks,
                  Array.filterMap((task) =>
                    Option.fromNullable(task.repository?.githubRepositoryId),
                  ),
                  Array.dedupe,
                ),
              ),
            ),
      },
    );

    yield* Effect.annotateCurrentSpan({
      "chat.stream_id": streamId,
      "gen_ai.conversation.id": chatId,
      "gen_ai.operation.name": "invoke_agent",
      "gen_ai.provider.name": modelProvider,
      "gen_ai.request.model": modelId,
    });

    const mutex = redis.synchronizedMutex(chatId, { unlockId });

    yield* mutex.adopt.pipe(
      Effect.catchTag("MutexLockNotOwnedError", () => mutex.awaitLock),
      Effect.tapError(() =>
        updateConversationState({
          conversationId: chatId,
          where: {
            OR: [
              { ongoingStreamId: streamId },
              { ongoingStreamId: null, generationRequestedAt: { not: null } },
            ],
          },
          data: { ongoingStreamId: null, generationRequestedAt: null, hasError: true },
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logError("Failed to clear the generation state after losing the lock", cause),
          ),
        ),
      ),
    );

    yield* trackGenerationHeartbeat({ chatId, streamId });

    const continuationSkipped =
      continuationTaskIds !== undefined &&
      newUiMessage === undefined &&
      queuedMessageId === undefined &&
      clientToolResult === undefined &&
      !(yield* continuationHasNewContext(chatId));

    if (continuationSkipped) {
      yield* skipContinuation({
        chatId,
        streamId,
        taskIds: continuationTaskIds,
        requestedAt: continuationRequestedAt,
        requestedById: memberId,
      });
      yield* queuedMessageScheduling.scheduleQueueDrain(chatId).pipe(Effect.ignore);

      return;
    }

    const existingChat = yield* db.memberAgentConversation
      .findUnique({ where: { id: chatId }, select: { id: true } })
      .pipe(Effect.map(Option.fromNullable));
    const claimed = yield* Option.match(existingChat, {
      onNone: () => Effect.succeed(1),
      onSome: () =>
        updateConversationState({
          conversationId: chatId,
          where: { OR: [{ ongoingStreamId: streamId }, { generationRequestedAt: { not: null } }] },
          data: { ongoingStreamId: streamId, generationRequestedAt: null, hasError: false },
        }),
    });

    if (claimed === 0) {
      yield* Effect.annotateCurrentSpan({ "chat.generation_withdrawn": true });
      yield* Effect.logInfo("Skipped a generation whose request was withdrawn", {
        chatId,
        streamId,
      });

      yield* releaseQueuedMessage(queuedMessageId!, streamId).pipe(
        Effect.ignore,
        Effect.when(() => queuedMessageId !== undefined),
      );
      yield* releaseAgentTaskContinuations({
        taskIds: continuationTaskIds!,
        claimId: streamId,
      }).pipe(
        Effect.ignore,
        Effect.when(() => continuationTaskIds !== undefined),
      );
      yield* db.memberAgentConversationEvent
        .deleteMany({ where: { assistantMessageId, assistantMessage: UNSTARTED_REPLY } })
        .pipe(
          Effect.ignore,
          Effect.when(() => assistantMessageId !== undefined),
        );
      yield* db.memberAgentConversationAssistantMessage
        .deleteMany({
          where: { id: assistantMessageId, conversationId: chatId, ...UNSTARTED_REPLY },
        })
        .pipe(
          Effect.ignore,
          Effect.when(() => assistantMessageId !== undefined),
        );
      yield* queuedMessageScheduling.scheduleQueueDrain(chatId).pipe(Effect.ignore);

      return;
    }

    yield* Effect.addFinalizer((exit) =>
      Effect.gen(function* () {
        const failed = Exit.isFailure(exit) && !Cause.isInterruptedOnly(exit.cause);

        if (!failed) return;

        const pausedAt = new Date(yield* Clock.currentTimeMillis);

        yield* updateConversationState({
          conversationId: chatId,
          where: { ongoingStreamId: null },
          data: { generationRequestedAt: null, hasError: true, queuePausedAt: pausedAt },
        }).pipe(Effect.timeout(LIFECYCLE_RELEASE_TIMEOUT));
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Failed to clear the pending generation marker", cause),
        ),
      ),
    );

    yield* Effect.addFinalizer((exit) =>
      Effect.gen(function* () {
        if (!Exit.isFailure(exit)) return;

        const cancelled = Cause.isInterruptedOnly(exit.cause);
        const releasedAt = yield* Clock.currentTimeMillis;

        yield* releaseGenerationRow({
          chatId,
          streamId,
          cancelled,
          failed: !cancelled,
          at: releasedAt,
        });
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Failed to release the ongoing generation stream", cause),
        ),
      ),
    );

    yield* deleteNotificationsByDeleteKeyForAllMembers(
      NotificationKeys.agentConversation(chatId),
    ).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Failed to clear agent attention notifications", cause),
      ),
      Effect.forkScoped,
    );

    const [
      {
        purpose,
        initiatedFromPostId,
        initiatedFromDirectMessageId,
        conversationType: storedConversationType,
      },
      memberPromptContext,
    ] = yield* Effect.all(
      [
        db.memberAgentConversation
          .findUnique({
            where: { id: chatId },
            select: {
              purpose: true,
              initiatedFromPostId: true,
              initiatedFromDirectMessageId: true,
              conversationType: true,
            },
          })
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.map(
              Option.getOrElse(() => ({
                purpose: "chat" as const,
                initiatedFromPostId: null,
                initiatedFromDirectMessageId: null,
                conversationType: "reintersect" as const,
              })),
            ),
          ),
        loadAgentPromptContext({ chatId, memberId }),
      ],
      { concurrency: "unbounded" },
    );
    const directRun = yield* resolveDirectRun({
      conversationId: chatId,
      directMessageId: initiatedFromDirectMessageId,
      conversationType: storedConversationType,
      member: { memberId, orgId: memberPromptContext.userData.orgId },
    });
    const { organization, promptVariables, user, userData } = yield* directRunPromptContext({
      directRun,
      loaded: memberPromptContext,
      chatId,
      memberId,
    });
    const harnessConversation = storedConversationType !== "reintersect";

    const [
      { codingEnabled, compiledPrompt, promptRef },
      { reasoningEffortToUse, contextWindow, cheapModel, model },
    ] = yield* Effect.all(
      [
        Effect.if(harnessConversation, {
          onTrue: () => Effect.succeed(harnessTurnPrompt(purpose)),
          onFalse: () => compileAgentPrompt({ organization, promptVariables, purpose, user }),
        }).pipe(
          Effect.map((prompt) => directRunPrompt(directRun, prompt)),
          Effect.tap(({ codingEnabled: enabled }) =>
            touchCodingSandboxTurn({ conversationId: chatId }).pipe(Effect.when(() => enabled)),
          ),
        ),
        validateOptions({
          modelProvider,
          userId: userData.userId,
          modelId,
          reasoningEffort,
        }),
      ],
      { concurrency: "unbounded" },
    );

    const session = analytics.forSubject({
      memberId,
      orgId: userData.orgId,
      userId: userData.userId,
    });

    const {
      chat,
      responseAlreadyPersisted,
      startedAt,
      uiMessages,
      modelMessages,
      attributionMemberId,
    } = yield* upsertChatAndGetMessages({
      chatId,
      queuedMessageId,
      streamId,
      eventId,
      assistantMessageId,
      modelProvider,
      modelId,
      reasoningEffort,
      newUiMessage,
      modelDetails: model,
      memberId,
      organizationId: userData.orgId,
      userId: userData.userId,
      clientToolResult,
      claimStream: Option.isNone(existingChat),
    }).pipe(
      Effect.tapErrorTag("AiGenerationError", (error) =>
        Effect.gen(function* () {
          const failedAt = yield* Clock.currentTimeMillis;

          yield* session.capture("agent_turn_failed", {
            conversation_id: chatId,
            stream_id: streamId,
            model_id: modelId,
            model_provider: modelProvider,
            agent_kind: storedConversationType,
            duration_ms: failedAt - turnStartedAt,
            outcome: "history_invalid",
            conversation_purpose: purpose,
            turn_trigger: turnTrigger,
            $insert_id: `agent-turn-failed-${streamId}`,
          });
        }).pipe(Effect.when(() => error.cause._tag === "AIValidationErrorCause")),
      ),
    );

    const turnResult = yield* Ref.make<AgentTurnResult>("answered");
    const streamEnd = yield* Ref.make(Option.none<AgentStreamEnd>());
    const nudgeResult = yield* Ref.make(Option.none<DeclarationSegmentResult>());
    const memoryRecord = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);

    yield* Effect.addFinalizer((exit) =>
      Effect.gen(function* () {
        const cancelled = Exit.isFailure(exit) && Cause.isInterruptedOnly(exit.cause);
        const failed = Exit.isFailure(exit) && !cancelled;
        const respondedAt = yield* Clock.currentTimeMillis;

        yield* releaseGenerationRow({
          chatId,
          streamId,
          cancelled,
          failed,
          at: respondedAt,
          respondedById: memberId,
        });

        const turnProperties = {
          conversation_id: chatId,
          stream_id: streamId,
          model_id: modelId,
          model_provider: modelProvider,
          agent_kind: storedConversationType,
          duration_ms: respondedAt - turnStartedAt,
          conversation_purpose: purpose,
          turn_trigger: turnTrigger,
        };
        const result = yield* Ref.get(turnResult);
        const memoryTurn = yield* Ref.get(memoryRecord);

        const memoryOn = yield* memoryEnabled({
          organizationId: userData.orgId,
          userId: userData.userId,
        });
        const reinforcedCount = yield* Effect.if(memoryOn, {
          onTrue: () =>
            scheduleMemoryReinforcements({
              chatId,
              organizationId: userData.orgId,
              record: memoryTurn,
              streamId,
              usedAtMillis: respondedAt,
            }),
          onFalse: () => Effect.succeed(0),
        });

        const failure = turnFailure({ exit, streamEnd: yield* Ref.get(streamEnd) });

        yield* Option.match(failure, {
          onNone: () =>
            session.capture("agent_turn_completed", {
              ...turnProperties,
              ...memoryTurnCounters(memoryTurn),
              memory_reinforced_count: reinforcedCount,
              result,
              $insert_id: `agent-turn-completed-${streamId}`,
              $set_once: { first_agent_run_at: new Date(respondedAt) },
            }),
          onSome: (turnFailed) =>
            session.capture("agent_turn_failed", {
              ...turnProperties,
              ...turnFailed,
              $insert_id: `agent-turn-failed-${streamId}`,
            }),
        }).pipe(Effect.when(() => !responseAlreadyPersisted));

        yield* marketing
          .scheduleActivation("firstAgentRun", userData.userId)
          .pipe(Effect.when(() => !(cancelled || failed)));

        yield* codingRuntimeScheduling
          .scheduleSandboxStop(chatId)
          .pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to schedule coding sandbox stop", { cause, chatId }),
            ),
          );
        yield* codingRuntimeScheduling
          .scheduleReviewSnapshot(chatId)
          .pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to schedule the coding review snapshot", { cause, chatId }),
            ),
          );
        yield* codingRuntimeScheduling
          .scheduleCacheSave({
            conversationId: chatId,
            memberId,
            orgId: userData.orgId,
            userId: userData.userId,
          })
          .pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to schedule the coding cache save", { cause, chatId }),
            ),
            Effect.when(() => codingEnabled),
          );
        yield* queuedMessageScheduling.scheduleQueueDrain(chatId).pipe(
          Effect.ignore,
          Effect.when(() => !(cancelled || failed)),
        );
        yield* clearCompletedTodos(chatId).pipe(Effect.ignore);

        if (cancelled) return;

        const attentionDelay = yield* AGENT_ATTENTION_NOTIFICATION_DELAY;
        yield* notify("agent-needs-attention", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
          delay: Duration.toMillis(attentionDelay),
        });
        yield* notify("agent-needs-attention-shared", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
          delay: Duration.toMillis(attentionDelay),
        });
        yield* notify("agent-task-outcome", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
        });
        yield* notify("agent-tool-approval", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
          delay: Duration.toMillis(attentionDelay),
        });
        yield* notify("agent-changes-ready", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
        });

        yield* memoryScheduling.scheduleConversationExtraction({ conversationId: chatId }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Failed to schedule memory extraction", { cause, chatId }),
          ),
          Effect.when(() => memoryOn && !(failed || responseAlreadyPersisted)),
        );
        yield* scheduleAgentMessagesSyncForTurn({
          conversationId: chatId,
          organizationId: userData.orgId,
          userId: userData.userId,
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Failed to schedule the agent message search sync", {
              cause,
              chatId,
            }),
          ),
          Effect.when(() => memoryOn),
        );

        yield* Effect.gen(function* () {
          const taskOutcome = yield* loadTaskOutcome(chatId);
          const nudge = yield* Ref.get(nudgeResult);

          yield* session.capture("agent_task_outcome_recorded", {
            conversation_id: chatId,
            stream_id: streamId,
            ...recordedTaskOutcome(
              Option.map(taskOutcome, ({ outcome }) => outcome),
              nudge,
            ),
            post_id: initiatedFromPostId ?? undefined,
            duration_ms: respondedAt - turnStartedAt,
            model_id: modelId,
            model_provider: modelProvider,
            agent_kind: storedConversationType,
            $insert_id: `task-outcome-recorded-${streamId}`,
          });
          yield* scheduleRunFinished({
            runId: chatId,
            postId: initiatedFromPostId,
            failed: failed || Option.isSome(failure),
            outcome: Option.map(taskOutcome, ({ outcome }) => outcome.kind),
            atMs: respondedAt,
          });
        }).pipe(Effect.when(() => purpose === "execute" && !responseAlreadyPersisted));
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Error updating member agent conversation in finalizer", cause),
        ),
      ),
    );

    const queuedMessage =
      queuedMessageId === undefined
        ? undefined
        : yield* db.memberAgentConversationQueuedMessage.findUnique({
            where: { id: queuedMessageId },
            select: { createdAt: true },
          });

    yield* session
      .capture("agent_turn_started", {
        conversation_id: chatId,
        stream_id: streamId,
        model_id: modelId,
        model_provider: modelProvider,
        agent_kind: storedConversationType,
        turn_trigger: turnTrigger,
        conversation_purpose: purpose,
        queue_wait_ms: queuedMessage
          ? Math.max(0, turnStartedAt - queuedMessage.createdAt.getTime())
          : undefined,
        $insert_id: `agent-turn-started-${streamId}`,
      })
      .pipe(Effect.when(() => !responseAlreadyPersisted));

    if (responseAlreadyPersisted) {
      if (continuationTaskIds !== undefined) {
        yield* consumeAgentTaskContinuations({ taskIds: continuationTaskIds, claimId: streamId });
      }
      if (queuedMessageId !== undefined) {
        yield* consumeQueuedMessage(queuedMessageId, streamId);
      }
      yield* settleClaimedSteers(chatId, streamId, "release");
      return;
    }

    yield* publishGenerationTrace(streamId);

    const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

    const turn = Effect.gen(function* () {
      const titleFiber = yield* createTitle({
        modelProvider,
        cheapModel,
        uiMessages,
        userId: userData.userId,
        chatId,
      }).pipe(
        Effect.when(
          () =>
            purpose === "chat" &&
            initiationId === undefined &&
            (uiMessages.length <= 1 || needsGeneratedTitle(chat.title)),
        ),
        Effect.catchAll((error) =>
          Effect.logError("Failed to generate a conversation title", {
            errorTag: error._tag,
            causeTag: error._tag === "AiGenerationError" ? error.cause._tag : undefined,
          }),
        ),
        Effect.as(undefined),
        Effect.fork,
      );

      const agentOptions = {
        codingEnabled,
        attributionMemberId,
        modelProvider,
        modelId,
        memberId,
        orgId: userData.orgId,
        userId: userData.userId,
        chatId,
        purpose,
        initiatedFromPostId,
        uiMessages,
        modelMessages,
        compiledPrompt,
        promptRef,
        reasoningEffortToUse,
        contextWindow,
        modelDetails: model,
        streamId,
        assistantMessageId,
        startedAt,
        continuationRepositoryIds,
        triggeringUserMessageId: newUiMessage?.role === "user" ? newUiMessage.id : undefined,
        attributeSenders: chat.hasMultipleParticipants,
        turnResult,
        streamEnd,
        nudgeResult,
        memoryRecord,
        directRun,
      } satisfies CreateAgentOptions;
      const agentTurn = Match.value(storedConversationType).pipe(
        Match.when(
          (rowType) => rowType !== conversationType,
          (rowType) =>
            finishMismatchedAgentTurn({
              ...agentOptions,
              conversationType: rowType,
              queuedConversationType: conversationType,
            }),
        ),
        Match.when("reintersect", () => runAgent(agentOptions)),
        Match.orElse((kind) =>
          runHarnessAgent({
            ...agentOptions,
            kind,
            owner: { memberId: chat.memberId, organizationId: chat.organizationId },
            instructionsContext: { user, workspace: organization },
            clientToolResult,
            continuing: turnTrigger === "user" && newUiMessage === undefined,
          }),
        ),
      );
      const agentFiber = yield* agentTurn.pipe(Effect.asVoid, Effect.fork);

      const interrupt = redis.synchronizedFiberInterrupt(streamId);

      yield* interrupt.attachFiber(agentFiber);

      yield* Effect.all([Fiber.join(agentFiber), Fiber.join(titleFiber)], {
        concurrency: "unbounded",
      });
    });

    yield* turn.pipe(
      observability.withTrace(
        agentTurnTraceInit({
          streamId,
          chatId,
          purpose,
          assistantMessageId,
          userData,
          modelProvider,
          modelId,
          reasoningEffort: reasoningEffortToUse,
          promptRef,
          replaySessionId: posthogSessionId,
          enabled: !(fixtureModels && UserModelCredentials.isFixtureModelId(modelId)),
          startedAt,
          input: agentTurnInput(newUiMessage, clientToolResult),
          trigger: turnTrigger,
          queuedMessageId,
          continuationTaskIds,
          initiationId,
        }),
      ),
    );

    yield* consumeAgentTaskContinuations({
      taskIds: continuationTaskIds!,
      claimId: streamId,
    }).pipe(Effect.when(() => continuationTaskIds !== undefined));
    yield* consumeQueuedMessage(queuedMessageId!, streamId).pipe(
      Effect.when(() => queuedMessageId !== undefined),
    );
    yield* settleClaimedSteers(chatId, streamId, "consume");
  }, Effect.scoped),
});
