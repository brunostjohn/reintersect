import type { ToolEffectContext } from "@reintersect/effect/ai";
import type {
  AgentConversationPurpose,
  ModelDetails,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import type { AgentTurnResult, AiPromptRef } from "@reintersect/effect/services";
import type { Instructions, ModelMessage, UIMessage } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { DeclarationSegmentResult, ExecuteSignals } from "#ai/executeDeclaration";
import type { AgentUIMessage } from "#exports/ai/index";
import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { PageRender } from "#services/pageRender";
import type { SearchSyncScheduler } from "#services/searchSync";
import { ModelProvider, PrismaService } from "@reintersect/database";
import {
  claudeCodeProviderOptions,
  codexProviderOptions,
  createClaudeCode,
  createCodex,
  createUIMessageStream,
  effectStreamToolToAiSdkTool,
  effectToolkitToAiSdkToolset,
  streamText,
  toUIMessageStream,
} from "@reintersect/effect/ai";
import {
  CurrentAiTrace,
  CurrentUser,
  childTraceContext,
  currentAiTrace,
  RedisClientService,
  ResumableStreams,
  setAiTraceOutput,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { hasToolCall, isLoopFinished } from "ai";
import {
  Cause,
  Deferred,
  Effect,
  Exit,
  Match,
  Option,
  Ref,
  Runtime,
  Scope,
  Stream,
  Struct,
} from "effect";
import { AgentComposioSessions } from "#ai/agentSession";
import { clientToolsSink } from "#ai/clientTools/sink";
import {
  type CompactedMessages,
  type LiveCompactionRequest,
  makeCompactionState,
  maybeCompactContext,
  summarizeCompaction,
} from "#ai/compaction/index";
import { declareOutcome, observeExecuteSignals } from "#ai/executeDeclaration";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { makeMemoryBlockState, maybeMemoryBlock, maybeRepositoryTopUp } from "#ai/memoryBlock";
import { withMemoryBlock } from "#ai/memoryBlockQuery";
import { browserScreenshotModelOutput } from "#ai/tools/coding/browserScreenshotHandler";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";
import {
  CodingToolkitLive,
  normalizeCodingToolFailure,
  OpenRepositoryStreamLive,
  runCommandStream,
  SubmitDraftPullRequestStreamLive,
} from "#ai/tools/coding/handlers";
import { awaitTasksStream } from "#ai/tools/coding/taskHandlers";
import {
  AwaitTasks,
  CodingToolkit,
  OpenRepository,
  RunCommand,
  SubmitDraftPullRequest,
} from "#ai/tools/coding/tools";
import {
  AgentConversationContext,
  type AgentMemoryToolContextValue,
  type AgentTurnMemoryRecord,
} from "#ai/tools/conversationContext";
import {
  ExecuteToolkit,
  ExecuteToolkitLive,
  FullReintersectToolkit,
  FullReintersectToolkitLive,
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_TOOL_NAMES,
  PrivateConversationToolkit,
  PrivateConversationToolkitLive,
} from "#ai/tools/reintersectToolkit";
import { AssetViewContext } from "#ai/tools/viewAsset";
import { makeTranscriptWriter, stampStreamCursors } from "#ai/transcript/index";
import {
  parkAgentTaskContinuations,
  promoteForegroundCommandTasks,
} from "#exports/services/agentTaskContinuations";
import { releaseSteerInjectClaims } from "#exports/services/messageQueue";
import { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import { CallDoItScheduling } from "#services/callDoItScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { priorReplyFailure } from "./agentError";
import { routeAgentInstructions } from "./agentInstructions";
import { failOnProviderErrorParts, runAgentStream } from "./agentStream";
import { agentTelemetryIntegrations } from "./agentTelemetry";
import { loadAgentTurnContext } from "./agentTurnContext";
import { assistantResponseSummary } from "./assistantResponseSummary";
import { definitionOnly, withTrailingCacheBreakpoint } from "./cacheBreakpoints";
import { clientTools } from "./clientTools";
import { lookupEmojiModelOutput } from "./lookupEmojiModelOutput";
import {
  type PersistAssistantResponseFailure,
  persistAssistantResponse,
} from "./persistAssistantResponse";
import { readFileModelOutput } from "./readFileModelOutput";
import { renderAssetPageModelOutput } from "./renderAssetPageModelOutput";
import { prepareReplyMessage } from "./replyMessage";
import { sanitizeCodingUIStream } from "./sanitizeCodingUIStream";
import {
  armSegmentBoundary,
  disarmSegmentBoundary,
  type SteerBoundarySignal,
  splitSteerSegments,
} from "./splitSteerSegments";
import { claimSteeredInjection, type SteeredInjection } from "./steeredMessages";
import { makeMessageTiming, recordStreamTiming } from "./streamTiming";
import { streamErrorMessage } from "./toolErrorText";
import { turnResultOf } from "./turnResult";
import { viewAssetModelOutput } from "./viewAssetModelOutput";

const AGENT_STREAM_MAX_REQUEST_RETRIES = 2;

type AgentTurnServices =
  | LayersProvidedByMainLive
  | MemoryScheduling
  | PageRender
  | SearchSyncScheduler;

export interface CreateAgentOptions {
  codingEnabled: boolean;
  attributionMemberId?: string;
  modelProvider: ModelProvider;
  modelId: string;
  memberId: string;
  orgId: string;
  userId: string;
  chatId: string;
  purpose: AgentConversationPurpose;
  initiatedFromPostId?: string | null;
  uiMessages: UIMessage[];
  modelMessages: ModelMessage[];
  compiledPrompt: string;
  promptRef: AiPromptRef;
  reasoningEffortToUse?: ReasoningEffort;
  contextWindow?: number;
  modelDetails: ModelDetails;
  streamId: string;
  assistantMessageId?: string;
  startedAt?: number;
  continuationRepositoryIds: ReadonlyArray<string>;
  triggeringUserMessageId?: string;
  attributeSenders: boolean;
  turnResult: Ref.Ref<AgentTurnResult>;
  streamEnd: Ref.Ref<Option.Option<AgentStreamEnd>>;
  nudgeResult: Ref.Ref<Option.Option<DeclarationSegmentResult>>;
  memoryRecord: Ref.Ref<AgentTurnMemoryRecord>;
}

export const runAgent = Effect.fn("ai.runAgent")(function* ({
  codingEnabled,
  attributionMemberId,
  modelProvider,
  modelId,
  memberId,
  orgId,
  userId,
  chatId,
  purpose,
  initiatedFromPostId,
  uiMessages,
  modelMessages,
  compiledPrompt,
  promptRef,
  reasoningEffortToUse,
  contextWindow,
  modelDetails,
  streamId,
  assistantMessageId,
  startedAt,
  continuationRepositoryIds,
  triggeringUserMessageId,
  attributeSenders,
  turnResult,
  streamEnd,
  nudgeResult,
  memoryRecord,
}: CreateAgentOptions) {
  const rs = yield* ResumableStreams;
  const redis = yield* RedisClientService;
  const db = yield* PrismaService;
  const runtime = yield* Effect.runtime<AgentTurnServices>();
  const scope = yield* Effect.scope;
  const codingWorkspace = yield* CodingWorkspace;
  const agentReferences = yield* AgentReferenceScheduler;
  const callDoIts = yield* CallDoItScheduling;
  const codingToolSemaphore = yield* Effect.makeSemaphore(1);
  const todoSemaphore = yield* Effect.makeSemaphore(1);

  const commitInitiator = yield* Ref.make(attributionMemberId);
  const trace = yield* currentAiTrace;

  const {
    replyMessageId,
    startedAt: replyStartedAt,
    seedMessage,
    seed,
  } = yield* prepareReplyMessage({
    chatId,
    memberId,
    uiMessages: uiMessages as AgentUIMessage[],
    assistantMessageId,
    startedAt,
    modelProvider,
    modelId,
    reasoningEffort: reasoningEffortToUse,
  });
  const currentReplyMessageId = yield* Ref.make(replyMessageId);
  const codingConversationContext = {
    conversationId: chatId,
    attributionMemberId: commitInitiator,
    triggeringUserMessageId,
    assistantMessageId: currentReplyMessageId,
  };

  if (codingEnabled) {
    yield* codingWorkspace.resetTouchedRepositories(chatId);
    yield* Effect.forEach(
      continuationRepositoryIds,
      (repositoryId) => codingWorkspace.seedTouchedRepository(chatId, repositoryId),
      { discard: true },
    );
    yield* Effect.addFinalizer(() => codingWorkspace.clearTouchedRepositories(chatId));
  }

  yield* Effect.addFinalizer((exit) =>
    codingEnabled
      ? Effect.gen(function* () {
          if (Exit.isFailure(exit) && Cause.isInterruptedOnly(exit.cause)) {
            yield* parkAgentTaskContinuations(chatId);

            return;
          }

          const promotedForegroundCommands = yield* promoteForegroundCommandTasks(chatId);
          if (Exit.isSuccess(exit) || promotedForegroundCommands > 0) return;

          const activeForegroundCommands = yield* db.memberAgentConversationCodingCommand.count({
            where: {
              sandbox: { conversationId: chatId },
              mode: "Foreground",
              state: { in: ["Queued", "Running"] },
            },
          });
          if (activeForegroundCommands > 0) return;

          yield* Effect.scoped(
            codingWorkspace
              .salvage()
              .pipe(
                Effect.provideService(CurrentUser, { memberId, orgId, userId }),
                Effect.provideService(CodingConversationContext, codingConversationContext),
              ),
          );
        }).pipe(
          Effect.timeout("45 seconds"),
          Effect.catchAllCause(() =>
            Effect.logWarning("Failed to preserve unfinished coding work at turn end"),
          ),
        )
      : Effect.void,
  );

  const {
    memoryAvailable,
    memoryExtrasAvailable,
    privateConversation,
    sensitiveValues,
    promptSuffix,
    memory,
    sessions,
    composioTools,
  } = yield* loadAgentTurnContext({
    codingEnabled,
    chatId,
    continuationRepositoryIds,
    contextMessages: modelMessages,
    initiatedFromPostId,
    purpose,
    user: { memberId, orgId, userId },
    runtime,
  });

  const memoryState = yield* makeMemoryBlockState;
  const memoryScopes = yield* Ref.make(memory.allowedScopes);

  const memoryToolContext: AgentMemoryToolContextValue = {
    allowedScopes: memoryScopes,
    privateConversation,
    participantMemberIds: memory.participantMemberIds,
    triggeringUserMessageId,
    assistantMessageId: currentReplyMessageId,
    attributionMemberId: commitInitiator,
    record: memoryRecord,
    sensitiveValues,
    codingEnabled,
    repositories: memory.repositories,
  };
  const memorySubject = { memberId, orgId, userId };
  const resumable = rs.forAI<AgentUIMessage>();
  const providerInstructions = routeAgentInstructions(
    modelProvider,
    `${compiledPrompt}${promptSuffix}`,
  );

  const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

  const adapter = yield* Effect.if(
    fixtureModels && UserModelCredentials.isFixtureModelId(modelId),
    {
      onTrue: () => Effect.succeed(createFixtureAdapter()),
      onFalse: () =>
        Match.value(modelProvider).pipe(
          Match.when(Match.is(ModelProvider.OpenAICodex), () =>
            createCodex(userId, {
              reasoningEffort:
                reasoningEffortToUse ?? modelDetails.defaultReasoningEffort ?? "medium",
              reasoningSummary: "detailed",
              instructions: providerInstructions.codexAdapter,
              sessionId: chatId,
              model: modelDetails,
            }),
          ),
          Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
            createClaudeCode(userId, { runtime, affinityKey: chatId }),
          ),
          Match.option,
          Effect.flatten,
        ),
    },
  );

  const withToolTrace =
    (toolCallId: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Option.match(trace, {
        onNone: () => effect,
        onSome: (current) =>
          Effect.provideService(effect, CurrentAiTrace, childTraceContext(current, toolCallId)),
      });

  const turnRuntime: Runtime.Runtime<AgentTurnServices> = Option.match(trace, {
    onNone: () => runtime,
    onSome: (current) => Runtime.provideService(runtime, CurrentAiTrace, current),
  });

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: FullReintersectToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(
        Effect.provideService(CurrentUser, { memberId, orgId, userId }),
        Effect.provideService(AgentComposioSessions, sessions),
        Effect.provideService(AgentConversationContext, {
          conversationId: chatId,
          todoSemaphore,
          memory: memoryToolContext,
        }),
        Effect.provideService(AssetViewContext, {
          codingEnabled,
          inputModalities: modelDetails.inputModalities ?? [],
        }),
        withToolTrace(toolCallId),
      ),
    runtime,
  }).pipe(Effect.provide(FullReintersectToolkitLive));
  const memoryTools = memoryAvailable ? tools : Struct.omit(tools, ...MEMORY_TOOL_NAMES);
  const scopedTools = memoryExtrasAvailable
    ? memoryTools
    : Struct.omit(memoryTools, ...MEMORY_EXTRAS_TOOL_NAMES);
  const turnTools = {
    ...scopedTools,
    ViewAsset: {
      ...tools.ViewAsset,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof tools.ViewAsset.toModelOutput>>[0]) =>
        viewAssetModelOutput({
          codingEnabled,
          inputModalities: modelDetails.inputModalities ?? [],
          input,
          output,
        }).pipe(
          Effect.provideService(CurrentUser, { memberId, orgId, userId }),
          Runtime.runPromise(turnRuntime),
        ),
    },
    RenderAssetPage: {
      ...tools.RenderAssetPage,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof tools.RenderAssetPage.toModelOutput>>[0]) =>
        renderAssetPageModelOutput({
          input,
          inputModalities: modelDetails.inputModalities ?? [],
          output,
        }).pipe(
          Effect.provideService(CurrentUser, { memberId, orgId, userId }),
          Runtime.runPromise(turnRuntime),
        ),
    },
    LookupEmoji: {
      ...tools.LookupEmoji,
      toModelOutput: ({
        output,
      }: Parameters<NonNullable<typeof tools.LookupEmoji.toModelOutput>>[0]) =>
        lookupEmojiModelOutput(output).pipe(
          Effect.provideService(CurrentUser, { memberId, orgId, userId }),
          Runtime.runPromise(turnRuntime),
        ),
    },
  };

  const executeTools = yield* Effect.if(purpose === "execute", {
    onTrue: () =>
      effectToolkitToAiSdkToolset({
        toolkit: ExecuteToolkit,
        transformToolEffect: (effect, { toolCallId }) =>
          effect.pipe(
            Effect.provideService(CurrentUser, { memberId, orgId, userId }),
            Effect.provideService(AgentComposioSessions, sessions),
            withToolTrace(toolCallId),
          ),
        runtime,
      }).pipe(Effect.provide(ExecuteToolkitLive)),
    onFalse: () => Effect.succeed({}),
  });

  const privateConversationTools = yield* Effect.if(privateConversation, {
    onTrue: () =>
      effectToolkitToAiSdkToolset({
        toolkit: PrivateConversationToolkit,
        transformToolEffect: (effect, { toolCallId }) =>
          effect.pipe(
            Effect.provideService(CurrentUser, { memberId, orgId, userId }),
            withToolTrace(toolCallId),
          ),
        runtime,
      }).pipe(Effect.provide(PrivateConversationToolkitLive)),
    onFalse: () => Effect.succeed({}),
  });

  const codingTools = yield* effectToolkitToAiSdkToolset({
    toolkit: CodingToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      codingToolSemaphore.withPermits(1)(
        effect.pipe(
          Effect.provideService(CurrentUser, { memberId, orgId, userId }),
          Effect.provideService(CodingConversationContext, codingConversationContext),
          Effect.provideService(Scope.Scope, scope),
          withToolTrace(toolCallId),
        ),
      ),
    runtime,
  }).pipe(Effect.provide(CodingToolkitLive));
  const codingToolsForModel = {
    ...codingTools,
    ReadFile: {
      ...codingTools.ReadFile,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof codingTools.ReadFile.toModelOutput>>[0]) =>
        readFileModelOutput({
          input,
          output,
          inputModalities: modelDetails.inputModalities ?? [],
        }).pipe(
          Effect.provideService(CurrentUser, { memberId, orgId, userId }),
          Effect.provideService(CodingConversationContext, codingConversationContext),
          Effect.provideService(Scope.Scope, scope),
          Runtime.runPromise(turnRuntime),
        ),
    },
    BrowserScreenshot: {
      ...codingTools.BrowserScreenshot,
      toModelOutput: ({
        output,
      }: Parameters<NonNullable<typeof codingTools.BrowserScreenshot.toModelOutput>>[0]) =>
        browserScreenshotModelOutput({
          output,
          inputModalities: modelDetails.inputModalities ?? [],
        }).pipe(
          Effect.provideService(CurrentUser, { memberId, orgId, userId }),
          Effect.provideService(CodingConversationContext, codingConversationContext),
          Effect.provideService(Scope.Scope, scope),
          Runtime.runPromise(turnRuntime),
        ),
    },
  };

  const transformTaskToolEffect = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    { toolCallId }: ToolEffectContext,
  ) =>
    effect.pipe(
      Effect.provideService(CurrentUser, { memberId, orgId, userId }),
      Effect.provideService(CodingConversationContext, codingConversationContext),
      Effect.provideService(Scope.Scope, scope),
      withToolTrace(toolCallId),
    );
  const transformCodingToolEffect = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    context: ToolEffectContext,
  ) => codingToolSemaphore.withPermits(1)(transformTaskToolEffect(effect, context));
  const streamingRunCommand = effectStreamToolToAiSdkTool({
    tool: RunCommand,
    handle: (input) =>
      normalizeCodingToolFailure(runCommandStream(input)).pipe(
        Effect.map((results) =>
          results.pipe(
            Stream.catchAll((failure) =>
              Stream.fromEffect(normalizeCodingToolFailure(Effect.fail(failure))),
            ),
            Stream.provideService(CodingConversationContext, codingConversationContext),
            Stream.provideContext(runtime.context),
          ),
        ),
      ),
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });
  const streamingOpenRepository = effectStreamToolToAiSdkTool({
    tool: OpenRepository,
    handle: OpenRepositoryStreamLive,
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });
  const streamingAwaitTasks = effectStreamToolToAiSdkTool({
    tool: AwaitTasks,
    handle: (input) =>
      normalizeCodingToolFailure(awaitTasksStream(input)).pipe(
        Effect.map((snapshots) =>
          snapshots.pipe(
            Stream.catchAll((failure) =>
              Stream.fromEffect(normalizeCodingToolFailure(Effect.fail(failure))),
            ),
            Stream.provideService(CodingConversationContext, codingConversationContext),
            Stream.provideContext(runtime.context),
          ),
        ),
      ),
    runtime,
    transformToolEffect: transformTaskToolEffect,
  });
  const streamingSubmitDraftPullRequest = effectStreamToolToAiSdkTool({
    tool: SubmitDraftPullRequest,
    handle: SubmitDraftPullRequestStreamLive,
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });

  const meta = yield* makeMessageTiming(uiMessages as AgentUIMessage[], replyStartedAt);
  const compactionState = yield* makeCompactionState;
  const executeSignals: ExecuteSignals = {
    declared: yield* Ref.make(false),
    awaitingClient: yield* Ref.make(false),
  };
  const lastPreparedMessages = yield* Ref.make<readonly ModelMessage[]>(modelMessages);
  const declarationContext = yield* Ref.make<readonly ModelMessage[]>(modelMessages);

  const agentTools = {
    ...composioTools,
    ...clientTools,
    ...turnTools,
    ...executeTools,
    ...privateConversationTools,
    ...(codingEnabled && {
      ...codingToolsForModel,
      OpenRepository: streamingOpenRepository,
      RunCommand: streamingRunCommand,
      AwaitTasks: streamingAwaitTasks,
      SubmitDraftPullRequest: streamingSubmitDraftPullRequest,
    }),
  };
  const instructions: Instructions | undefined =
    providerInstructions.stream === undefined
      ? undefined
      : {
          role: "system",
          content: providerInstructions.stream,
          providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
        };
  const reasoning = reasoningEffortToUse === "max" ? undefined : reasoningEffortToUse;
  const providerOptions = {
    ...codexProviderOptions(chatId),
    ...(modelProvider === ModelProvider.AnthropicClaudeCode
      ? claudeCodeProviderOptions(reasoningEffortToUse)
      : {}),
  };

  const liveCompactionRequest: LiveCompactionRequest = {
    modelProvider,
    model: adapter(modelId),
    modelId,
    instructions,
    tools: definitionOnly(agentTools),
    reasoning,
    providerOptions,
  };

  const transcript = yield* makeTranscriptWriter({ conversationId: chatId, streamId });

  yield* Effect.when(transcript.reopen(replyMessageId), () => seedMessage !== undefined);

  const openModelStream = (attempt: number) =>
    Effect.gen(function* () {
      const telemetryIntegrations = yield* agentTelemetryIntegrations({
        modelProvider,
        prompt: promptRef,
        spanName: "agent_step",
        properties: { attempt },
        modelParameters: { reasoning_effort: reasoningEffortToUse },
      });
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const segmentReset = yield* Ref.make(false);

      yield* releaseSteerInjectClaims(chatId, streamId).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Failed to release steer inject claims", { cause, chatId }),
        ),
        Effect.provide(runtime.context),
      );

      const { fullStream } = yield* streamText({
        model: adapter(modelId),
        instructions,
        messages: withTrailingCacheBreakpoint(modelMessages),
        maxRetries: AGENT_STREAM_MAX_REQUEST_RETRIES,
        telemetry: {
          isEnabled: true,
          functionId: "generateAgent",
          recordInputs: false,
          recordOutputs: false,
          integrations: telemetryIntegrations,
        },
        reasoning,
        tools: agentTools,
        toolOrder: [],
        providerOptions,
        stopWhen: [isLoopFinished(), hasToolCall("TaskComplete", "TaskFailed")],
        prepareStep: async ({ messages, steps }) => {
          const currentCommitInitiator = await Ref.get(commitInitiator).pipe(
            Runtime.runPromise(turnRuntime),
          );
          const compacted = await maybeCompactContext({
            state: compactionState,
            conversationId: chatId,
            contextWindow,
            sensitiveValues,
            attributeSenders,
            codingEnabled,
            user: { memberId, orgId, userId },
            uiMessages: uiMessages as AgentUIMessage[],
            messages,
            lastStepUsage: steps.at(-1)?.usage,
            placement: {
              stepNumber: steps.length,
              assistantMessageId: replyMessageId,
              beginSegment: armSegmentBoundary({
                boundary,
                segmentReset,
                reason: "compaction",
                triggeredById: currentCommitInitiator ?? memberId,
              }),
              abandonSegment: disarmSegmentBoundary({ boundary, segmentReset }),
            },
            summarize: (history) =>
              summarizeCompaction({ source: { live: liveCompactionRequest }, messages: history }),
          }).pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Context compaction check failed", { cause, chatId }).pipe(
                Effect.as(Option.none<CompactedMessages>()),
              ),
            ),
            Runtime.runPromise(turnRuntime),
          );

          const steered = await claimSteeredInjection({
            conversationId: chatId,
            streamId,
            attributeSenders,
            codingEnabled,
            modelDetails,
            user: { memberId, orgId, userId },
          }).pipe(
            Effect.tap(({ attributionMemberId: sender }) =>
              Ref.update(commitInitiator, (current) => sender ?? current),
            ),
            Effect.tap(({ messages: injectedMessages, attributionMemberId: sender }) =>
              Effect.when(
                armSegmentBoundary({
                  boundary,
                  segmentReset,
                  reason: "steer",
                  triggeredById: sender ?? memberId,
                }),
                () => injectedMessages.length > 0 && steps.length > 0,
              ),
            ),
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to claim steered messages", { cause, chatId }).pipe(
                Effect.as<SteeredInjection>({ rows: [], messages: [] }),
              ),
            ),
            Runtime.runPromise(turnRuntime),
          );

          const memoryBlock = await maybeMemoryBlock({
            circleLabels: memory.circleLabels,
            context: memoryToolContext,
            conversationId: chatId,
            messages,
            repositoryLabels: memory.repositories.map(({ label }) => label),
            state: memoryState,
            stepNumber: steps.length,
            subject: memorySubject,
          }).pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Could not prepare the memory block", { cause, chatId }).pipe(
                Effect.as(Option.none<string>()),
              ),
            ),
            Runtime.runPromise(turnRuntime),
          );

          const topUp = await Effect.if(memoryAvailable, {
            onTrue: () =>
              maybeRepositoryTopUp({
                context: memoryToolContext,
                conversationId: chatId,
                messages,
                stepNumber: steps.length,
                subject: memorySubject,
              }),
            onFalse: () => Effect.succeed(Option.none<ModelMessage>()),
          }).pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Could not top up repository memory", { cause, chatId }).pipe(
                Effect.as(Option.none<ModelMessage>()),
              ),
            ),
            Runtime.runPromise(turnRuntime),
          );

          const base = Option.getOrElse(compacted, () => messages);
          const composed = [
            ...base,
            ...steered.messages,
            ...Option.match(topUp, { onNone: () => [], onSome: (message) => [message] }),
          ];

          const prepared = withTrailingCacheBreakpoint(
            Option.match(memoryBlock, {
              onNone: () => composed,
              onSome: (block) => [...withMemoryBlock(composed, block)],
            }),
          );

          await Ref.set(lastPreparedMessages, prepared).pipe(Runtime.runPromise(turnRuntime));

          return { messages: prepared };
        },
        onStepEnd: async ({ response }) => {
          await Ref.get(lastPreparedMessages).pipe(
            Effect.flatMap((prepared) =>
              Ref.set(declarationContext, [...prepared, ...response.messages]),
            ),
            Runtime.runPromise(turnRuntime),
          );
        },
      });

      const uiStream = yield* toUIMessageStream<typeof agentTools, AgentUIMessage>({
        stream: failOnProviderErrorParts(fullStream),
        sendSources: true,
        sendReasoning: true,
        sendStart: true,
        sendFinish: true,
        onError: streamErrorMessage,
        originalMessages: uiMessages as AgentUIMessage[],
        generateMessageId: () => replyMessageId,
        messageMetadata: ({ part }) =>
          Runtime.runSync(runtime)(recordStreamTiming({ part, meta, segmentReset })),
        runtime,
      });

      const observed = observeExecuteSignals(executeSignals)(uiStream);

      const sanitized = codingEnabled
        ? sanitizeCodingUIStream(
            observed,
            new Set(Object.keys(codingToolsForModel)),
            sensitiveValues,
          )
        : observed;

      return splitSteerSegments(sanitized, {
        chatId,
        modelProvider,
        modelId,
        reasoningEffort: reasoningEffortToUse,
        boundary,
        currentReplyMessageId,
        seedMessage,
        writer: transcript,
      }).pipe(Stream.provideContext(turnRuntime.context));
    });

  const persisted = yield* Deferred.make<void, PersistAssistantResponseFailure>();

  const stream = yield* createUIMessageStream<AgentUIMessage, AgentTurnServices>({
    originalMessages: uiMessages as AgentUIMessage[],
    generateId: () => replyMessageId,
    onError: streamErrorMessage,
    execute: (writer) =>
      runAgentStream({
        writer,
        provider: modelProvider,
        priorFailure: priorReplyFailure(seedMessage),
        openStream: openModelStream,
      }).pipe(
        Effect.tap((end) => Ref.set(streamEnd, Option.some(end))),
        Effect.tap((end) =>
          declareOutcome({
            writer,
            purpose,
            end,
            signals: executeSignals,
            declarationContext,
            currentReplyMessageId,
            nudgeResult,
            model: adapter(modelId),
            instructions,
            tools: executeTools,
            meta,
            modelProvider,
            promptRef,
            reasoning,
            providerOptions,
            runtime,
          }),
        ),
        Effect.andThen(
          codingEnabled
            ? codingWorkspace.assertTouchedRepositoriesPublished().pipe(
                Effect.provideService(CurrentUser, { memberId, orgId, userId }),
                Effect.provideService(CodingConversationContext, codingConversationContext),
                Effect.mapError(
                  (error) =>
                    new CodingTurnIncompleteError({
                      message:
                        error instanceof Error
                          ? error.message
                          : "Coding changes must be committed and submitted to a draft pull request before the turn can finish.",
                    }),
                ),
                Effect.orDie,
              )
            : Effect.void,
        ),
        Effect.provideService(Scope.Scope, scope),
      ),
    onStepEnd: (event) => transcript.step(event.responseMessage),
    onEnd: ({ responseMessage }) => {
      const summary = assistantResponseSummary(responseMessage);

      return setAiTraceOutput(summary.output, { error: summary.error }).pipe(
        Effect.zipRight(Ref.set(turnResult, turnResultOf(responseMessage))),
        Effect.zipRight(
          persistAssistantResponse({
            chatId,
            streamId,
            memberId,
            responseMessage,
            writer: transcript,
          }),
        ),
        Effect.tapError((error) =>
          Effect.logError("Failed to persist the agent response message", error),
        ),
        Effect.tap(() =>
          agentReferences
            .scheduleBinding({ conversationId: chatId, assistantMessageId: responseMessage.id })
            .pipe(
              Effect.catchTags({
                AddJobError: ({ jobId }) =>
                  Effect.logWarning("Could not queue agent reference binding", { jobId }),
                GetQueueError: ({ jobId }) =>
                  Effect.logWarning("Could not find the agent reference queue", { jobId }),
              }),
            ),
        ),
        Effect.tap(() =>
          callDoIts
            .scheduleRelay({ conversationId: chatId, assistantMessageId: responseMessage.id })
            .pipe(
              Effect.catchTags({
                AddJobError: ({ jobId }) =>
                  Effect.logWarning("Could not queue the call Do it relay", { jobId }),
                GetQueueError: ({ jobId }) =>
                  Effect.logWarning("Could not find the call Do it relay queue", { jobId }),
              }),
              Effect.when(() => purpose === "execute"),
            ),
        ),
        Effect.intoDeferred(persisted),
        Effect.asVoid,
      );
    },
    runtime,
  });

  const oneShot = redis.oneShot(streamId);

  const resumableStream = yield* resumable.create(stampStreamCursors({ stream, seed }), streamId);

  yield* oneShot.send;

  yield* Stream.run(resumableStream, clientToolsSink);
  yield* Deferred.await(persisted);
}, Effect.scoped);
