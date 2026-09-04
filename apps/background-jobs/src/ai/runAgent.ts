import type { ToolEffectContext } from "@reintersect/effect/ai";
import type {
  AgentConversationPurpose,
  ModelDetails,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { ModelMessage, UIMessage } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import type { LayersProvidedByMainLive } from "#layers";
import { createId } from "@paralleldrive/cuid2";
import { ModelProvider, PrismaService } from "@reintersect/database";
import {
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
  Array,
  Cause,
  Deferred,
  Effect,
  Exit,
  Match,
  Option,
  pipe,
  Ref,
  Runtime,
  Schedule,
  Scope,
  Stream,
} from "effect";
import { AgentComposioSessions } from "#ai/agentSession";
import { clientToolsSink } from "#ai/clientTools/sink";
import {
  type CompactedMessages,
  makeCompactionState,
  maybeCompactContext,
  summarizeCompaction,
} from "#ai/compaction/index";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";
import {
  CodingToolkitLive,
  normalizeCodingToolFailure,
  OpenRepositoryStreamLive,
  RunCommandLive,
  SubmitDraftPullRequestStreamLive,
} from "#ai/tools/coding/handlers";
import {
  CodingToolkit,
  OpenRepository,
  RunCommand,
  SubmitDraftPullRequest,
  WaitCommand,
} from "#ai/tools/coding/tools";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import {
  ExecuteToolkit,
  ExecuteToolkitLive,
  FullReintersectToolkit,
  FullReintersectToolkitLive,
  PrivateConversationToolkit,
  PrivateConversationToolkitLive,
} from "#ai/tools/reintersectToolkit";
import { parkCodingContinuations } from "#exports/services/codingRuntime";
import { releaseSteerInjectClaims } from "#exports/services/messageQueue";
import { CodingWorkspace } from "#services/codingWorkspace";
import { routeAgentInstructions } from "./agentInstructions";
import { failOnProviderErrorParts, runAgentStream } from "./agentStream";
import { agentTelemetryIntegrations } from "./agentTelemetry";
import { loadAgentTurnContext } from "./agentTurnContext";
import { assistantResponseSummary } from "./assistantResponseSummary";
import { clientTools } from "./clientTools";
import {
  type PersistAssistantResponseFailure,
  persistAssistantResponse,
} from "./persistAssistantResponse";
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

const AGENT_STREAM_MAX_REQUEST_RETRIES = 2;
const MAX_NATIVE_TOOL_FILE_BYTES = 20 * 1024 * 1024;

export interface CreateAgentOptions {
  codingEnabled: boolean;
  modelProvider: ModelProvider;
  modelId: string;
  memberId: string;
  orgId: string;
  userId: string;
  chatId: string;
  purpose: AgentConversationPurpose;
  uiMessages: UIMessage[];
  modelMessages: ModelMessage[];
  compiledPrompt: string;
  promptRef: AiPromptRef;
  reasoningEffortToUse?: ReasoningEffort;
  contextWindow?: number;
  cheapModel: ModelDetails;
  modelDetails: ModelDetails;
  streamId: string;
  assistantMessageId?: string;
  startedAt?: number;
  continuationRepositoryId?: string;
  triggeringUserMessageId?: string;
  attributeSenders: boolean;
}

export const runAgent = Effect.fn("ai.runAgent")(function* ({
  codingEnabled,
  modelProvider,
  modelId,
  memberId,
  orgId,
  userId,
  chatId,
  purpose,
  uiMessages,
  modelMessages,
  compiledPrompt,
  promptRef,
  reasoningEffortToUse,
  contextWindow,
  cheapModel,
  modelDetails,
  streamId,
  assistantMessageId,
  startedAt,
  continuationRepositoryId,
  triggeringUserMessageId,
  attributeSenders,
}: CreateAgentOptions) {
  const rs = yield* ResumableStreams;
  const redis = yield* RedisClientService;
  const db = yield* PrismaService;
  const runtime = yield* Effect.runtime<LayersProvidedByMainLive>();
  const scope = yield* Effect.scope;
  const codingWorkspace = yield* CodingWorkspace;
  const codingToolSemaphore = yield* Effect.makeSemaphore(1);
  const todoSemaphore = yield* Effect.makeSemaphore(1);

  const trace = yield* currentAiTrace;
  const codingConversationContext = {
    conversationId: chatId,
    triggeringUserMessageId,
    assistantMessageId,
  };

  if (codingEnabled) {
    yield* codingWorkspace.resetTouchedRepositories(chatId);
    if (continuationRepositoryId !== undefined) {
      yield* codingWorkspace.seedTouchedRepository(chatId, continuationRepositoryId);
    }
    yield* Effect.addFinalizer(() => codingWorkspace.clearTouchedRepositories(chatId));
  }

  yield* Effect.addFinalizer((exit) =>
    codingEnabled && Exit.isFailure(exit)
      ? Effect.gen(function* () {
          if (Cause.isInterruptedOnly(exit.cause)) {
            yield* parkCodingContinuations(chatId);

            return;
          }

          const promotedForegroundCommands =
            yield* db.memberAgentConversationCodingCommand.updateMany({
              where: {
                sandbox: { conversationId: chatId },
                mode: "Foreground",
                state: { in: ["Queued", "Running"] },
                continuationState: "Disabled",
              },
              data: { continuationState: "AwaitingCompletion" },
            });
          if (promotedForegroundCommands.count > 0) return;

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

  const { privateConversation, sensitiveValues, promptSuffix, sessions, composioTools } =
    yield* loadAgentTurnContext({
      codingEnabled,
      chatId,
      user: { memberId, orgId, userId },
      runtime,
    });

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
              reasoningEffort: reasoningEffortToUse ?? "medium",
              reasoningSummary: "auto",
              instructions: providerInstructions.codexAdapter,
            }),
          ),
          Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
            createClaudeCode(userId, { runtime }),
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

  const turnRuntime: Runtime.Runtime<LayersProvidedByMainLive> = Option.match(trace, {
    onNone: () => runtime,
    onSome: (current) => Runtime.provideService(runtime, CurrentAiTrace, current),
  });

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: FullReintersectToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(
        Effect.provideService(CurrentUser, { memberId, orgId, userId }),
        Effect.provideService(AgentComposioSessions, sessions),
        Effect.provideService(AgentConversationContext, { conversationId: chatId, todoSemaphore }),
        withToolTrace(toolCallId),
      ),
    runtime,
  }).pipe(Effect.provide(FullReintersectToolkitLive));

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
  const nativeMediaType = (path: string) => {
    const extension = path.toLowerCase().split(".").at(-1);
    if (extension === "png") return "image/png";
    if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
    if (extension === "gif") return "image/gif";
    if (extension === "webp") return "image/webp";
    if (extension === "pdf") return "application/pdf";
    return undefined;
  };
  const modelAcceptsMediaType = (mediaType: string) =>
    mediaType === "application/pdf"
      ? modelDetails.inputModalities?.includes("pdf") === true
      : modelDetails.inputModalities?.includes("image") === true;
  const codingToolsForModel = {
    ...codingTools,
    ReadFile: {
      ...codingTools.ReadFile,
      toModelOutput: async ({
        input,
        output,
      }: {
        input: { repositoryId?: string; path: string };
        output: { readonly bytes?: number };
      }) => {
        const jsonOnly = (value: unknown) => ({ type: "json" as const, value: value as never });
        const mediaType = nativeMediaType(input.path);
        if (mediaType === undefined || !modelAcceptsMediaType(mediaType)) return jsonOnly(output);
        if ((output.bytes ?? 0) > MAX_NATIVE_TOOL_FILE_BYTES) {
          return jsonOnly({ ...output, truncated: true });
        }
        const bytes = await workspaceFileBytes(input).pipe(Runtime.runPromise(turnRuntime));
        if (bytes.byteLength > MAX_NATIVE_TOOL_FILE_BYTES) {
          return jsonOnly({ ...output, truncated: true });
        }
        return {
          type: "content" as const,
          value: [
            { type: "text" as const, text: JSON.stringify(output) },
            {
              type: "file" as const,
              mediaType,
              filename: input.path.split("/").at(-1),
              data: { type: "data" as const, data: bytes },
            },
          ],
        };
      },
    },
  };

  function workspaceFileBytes(input: { readonly repositoryId?: string; readonly path: string }) {
    return Effect.gen(function* () {
      const workspace = yield* CodingWorkspace;
      const located = yield* input.repositoryId === undefined
        ? workspace.attachmentPath({ path: input.path })
        : workspace.repositoryPath({ repositoryId: input.repositoryId, path: input.path });
      return yield* located.sandbox.readBinaryFile({ path: located.absolute });
    }).pipe(
      Effect.provideService(CurrentUser, { memberId, orgId, userId }),
      Effect.provideService(CodingConversationContext, codingConversationContext),
      Effect.provideService(Scope.Scope, scope),
    );
  }

  const transformCodingToolEffect = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    { toolCallId }: ToolEffectContext,
  ) =>
    codingToolSemaphore.withPermits(1)(
      effect.pipe(
        Effect.provideService(CurrentUser, { memberId, orgId, userId }),
        Effect.provideService(CodingConversationContext, codingConversationContext),
        Effect.provideService(Scope.Scope, scope),
        withToolTrace(toolCallId),
      ),
    );
  const streamCommand = (commandId: string, samples: number) =>
    Stream.repeatEffectWithSchedule(
      Effect.flatMap(CodingWorkspace, (workspace) => workspace.commandResult(commandId)).pipe(
        Effect.provideService(CodingConversationContext, codingConversationContext),
        normalizeCodingToolFailure,
      ),
      Schedule.spaced("1 second"),
    ).pipe(
      Stream.take(samples),
      Stream.takeUntil(({ status }) => status !== "running"),
      Stream.provideContext(runtime.context),
    );
  const streamingRunCommand = effectStreamToolToAiSdkTool({
    tool: RunCommand,
    handle: (input) =>
      normalizeCodingToolFailure(RunCommandLive(input)).pipe(
        Effect.map((started) =>
          Stream.concat(
            Stream.succeed(started),
            streamCommand(started.commandId, Math.ceil((input.waitMilliseconds ?? 5000) / 1000)),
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
  const streamingWaitCommand = effectStreamToolToAiSdkTool({
    tool: WaitCommand,
    handle: (input) =>
      Effect.succeed(
        streamCommand(input.commandId, Math.ceil((input.waitMilliseconds ?? 5000) / 1000)),
      ),
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });
  const streamingSubmitDraftPullRequest = effectStreamToolToAiSdkTool({
    tool: SubmitDraftPullRequest,
    handle: SubmitDraftPullRequestStreamLive,
    runtime,
    transformToolEffect: transformCodingToolEffect,
  });

  const meta = yield* makeMessageTiming(uiMessages as AgentUIMessage[], startedAt);
  const compactionState = yield* makeCompactionState;
  const agentTools = {
    ...composioTools,
    ...clientTools,
    ...tools,
    ...executeTools,
    ...privateConversationTools,
    ...(codingEnabled && {
      ...codingToolsForModel,
      OpenRepository: streamingOpenRepository,
      RunCommand: streamingRunCommand,
      WaitCommand: streamingWaitCommand,
      SubmitDraftPullRequest: streamingSubmitDraftPullRequest,
    }),
  };

  const seedAssistantMessage = pipe(
    Array.last(uiMessages as AgentUIMessage[]),
    Option.filter((message) => message.role === "assistant"),
    Option.getOrUndefined,
  );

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
        instructions: providerInstructions.stream,
        messages: modelMessages,
        maxRetries: AGENT_STREAM_MAX_REQUEST_RETRIES,
        telemetry: {
          isEnabled: true,
          functionId: "generateAgent",
          recordInputs: false,
          recordOutputs: false,
          integrations: telemetryIntegrations,
        },
        reasoning: reasoningEffortToUse === "max" ? undefined : reasoningEffortToUse,
        tools: agentTools,
        stopWhen: [isLoopFinished(), hasToolCall("TaskComplete", "TaskFailed")],
        prepareStep: async ({ messages, steps }) => {
          const compacted = await maybeCompactContext({
            state: compactionState,
            conversationId: chatId,
            contextWindow,
            sensitiveValues,
            uiMessages: uiMessages as AgentUIMessage[],
            messages,
            lastStepUsage: steps.at(-1)?.usage,
            placement: {
              stepNumber: steps.length,
              assistantMessageId,
              beginSegment: armSegmentBoundary({
                boundary,
                segmentReset,
                reason: "compaction",
                triggeredById: memberId,
              }),
              abandonSegment: disarmSegmentBoundary({ boundary, segmentReset }),
            },
            summarize: (history) =>
              summarizeCompaction({
                modelProvider,
                cheapModel,
                userId,
                messages: history,
                runtime,
              }),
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
          }).pipe(
            Effect.tap(({ rows }) =>
              Effect.when(
                armSegmentBoundary({
                  boundary,
                  segmentReset,
                  reason: "steer",
                  triggeredById: rows[0]?.authorId ?? memberId,
                }),
                () => rows.length > 0 && steps.length > 0,
              ),
            ),
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to claim steered messages", { cause, chatId }).pipe(
                Effect.as<SteeredInjection>({ rows: [], messages: [] }),
              ),
            ),
            Runtime.runPromise(turnRuntime),
          );

          if (Option.isNone(compacted) && steered.messages.length === 0) return {};

          const base = Option.getOrElse(compacted, () => messages);

          return { messages: [...base, ...steered.messages] };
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
        generateMessageId: () => assistantMessageId ?? createId(),
        messageMetadata: ({ part }) =>
          Runtime.runSync(runtime)(recordStreamTiming({ part, meta, segmentReset })),
        runtime,
      });

      const sanitized = codingEnabled
        ? sanitizeCodingUIStream(
            uiStream,
            new Set(Object.keys(codingToolsForModel)),
            sensitiveValues,
          )
        : uiStream;

      return splitSteerSegments(sanitized, {
        chatId,
        memberId,
        modelProvider,
        modelId,
        reasoningEffort: reasoningEffortToUse,
        boundary,
        seedMessage: seedAssistantMessage,
      }).pipe(Stream.provideContext(turnRuntime.context));
    });

  const persisted = yield* Deferred.make<void, PersistAssistantResponseFailure>();

  const stream = yield* createUIMessageStream<AgentUIMessage, LayersProvidedByMainLive>({
    originalMessages: uiMessages as AgentUIMessage[],
    generateId: () => assistantMessageId ?? createId(),
    onError: streamErrorMessage,
    execute: (writer) =>
      runAgentStream({ writer, provider: modelProvider, openStream: openModelStream }).pipe(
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
    onEnd: ({ responseMessage }) => {
      const summary = assistantResponseSummary(responseMessage);

      return setAiTraceOutput(summary.output, { error: summary.error }).pipe(
        Effect.zipRight(
          persistAssistantResponse({
            chatId,
            streamId,
            memberId,
            modelProvider,
            modelId,
            reasoningEffort: reasoningEffortToUse,
            responseMessage,
          }),
        ),
        Effect.tapError((error) =>
          Effect.logError("Failed to persist the agent response message", error),
        ),
        Effect.intoDeferred(persisted),
        Effect.asVoid,
      );
    },
    runtime,
  });

  const oneShot = redis.oneShot(streamId);

  const resumableStream = yield* resumable.create(stream, streamId);

  yield* oneShot.send;

  yield* Stream.run(resumableStream, clientToolsSink);
  yield* Deferred.await(persisted);
  yield* codingWorkspace.saveCaches().pipe(
    Effect.provideService(CurrentUser, { memberId, orgId, userId }),
    Effect.provideService(CodingConversationContext, codingConversationContext),
    Effect.timeout("5 minutes"),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to publish coding workspace caches", {
        cause,
        conversationId: chatId,
      }),
    ),
    Effect.when(() => codingEnabled),
  );
}, Effect.scoped);
