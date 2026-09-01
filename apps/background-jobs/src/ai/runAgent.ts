import type { AgentConversationPurpose, ReasoningEffort } from "@reintersect/effect/schema";
import type {
  AiPromptRef,
  FreshnessOutcome,
  IntegrationFreshness,
  WorkspaceIntegrationFreshness,
} from "@reintersect/effect/services";
import type { ModelMessage, UIMessage } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import type { LayersProvidedByMainLive } from "#layers";
import { createId } from "@paralleldrive/cuid2";
import { ModelProvider } from "@reintersect/database";
import {
  createClaudeCode,
  createCodex,
  createUIMessageStream,
  effectToolkitToAiSdkToolset,
  streamText,
  toUIMessageStream,
} from "@reintersect/effect/ai";
import {
  Composio,
  CurrentAiTrace,
  CurrentUser,
  childTraceContext,
  composioWorkspaceUserId,
  currentAiTrace,
  Integrations,
  RedisClientService,
  ResumableStreams,
  setAiTraceOutput,
  UserModelCredentials,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { hasToolCall, isLoopFinished } from "ai";
import { Array, Deferred, Effect, Either, Match, Option, Runtime, Scope, Stream } from "effect";
import { AgentComposioSessions } from "#ai/agentSession";
import { clientToolsSink } from "#ai/clientTools/sink";
import { buildDualComposioTools } from "#ai/dualComposio/wrap";
import { createFixtureAdapter } from "#ai/fixtureModel";
import {
  ExecuteToolkit,
  ExecuteToolkitLive,
  FullReintersectToolkit,
  FullReintersectToolkitLive,
} from "#ai/tools/reintersectToolkit";
import { routeAgentInstructions } from "./agentInstructions";
import { failOnProviderErrorParts, runAgentStream } from "./agentStream";
import { agentTelemetryIntegrations } from "./agentTelemetry";
import { assistantResponseSummary } from "./assistantResponseSummary";
import { clientTools } from "./clientTools";
import {
  type PersistAssistantResponseFailure,
  persistAssistantResponse,
} from "./persistAssistantResponse";
import { makeMessageTiming, recordStreamTiming } from "./streamTiming";

const AGENT_STREAM_MAX_REQUEST_RETRIES = 2;

export interface CreateAgentOptions {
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
  streamId: string;
  assistantMessageId?: string;
  startedAt?: number;
}

export const runAgent = Effect.fn("ai.runAgent")(function* ({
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
  streamId,
  assistantMessageId,
  startedAt,
}: CreateAgentOptions) {
  const rs = yield* ResumableStreams;
  const composio = yield* Composio;
  const integrations = yield* Integrations;
  const workspaceIntegrations = yield* WorkspaceIntegrations;
  const redis = yield* RedisClientService;
  const runtime = yield* Effect.runtime<LayersProvidedByMainLive>();

  const trace = yield* currentAiTrace;
  const resumable = rs.forAI<AgentUIMessage>();
  const providerInstructions = routeAgentInstructions(modelProvider, compiledPrompt);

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

  const freshness = yield* Effect.all(
    [
      integrations.ensureFreshForMember({ memberId }),
      workspaceIntegrations.ensureFreshForOrg({ orgId }),
    ],
    { concurrency: 2 },
  ).pipe(
    Effect.map(
      ([member, workspace]): ReadonlyArray<
        FreshnessOutcome<IntegrationFreshness | WorkspaceIntegrationFreshness>
      > => [...member, ...workspace],
    ),
  );

  yield* Effect.forEach(
    Array.filterMap(freshness, ({ provider, outcome }) =>
      Either.isLeft(outcome)
        ? Option.some({
            provider,
            errorTag: outcome.left._tag,
            causeTag: outcome.left.cause._tag,
          })
        : Option.none(),
    ),
    (failure) =>
      Effect.logWarning("Could not refresh an integration before the agent run", failure),
    { discard: true },
  );

  const [personalSession, workspaceSession] = yield* Effect.all(
    [
      composio.create(memberId, { manageConnections: false }),
      composio.create(composioWorkspaceUserId(orgId), { manageConnections: false }),
    ],
    { concurrency: 2 },
  );
  const sessions = { personal: personalSession, workspace: workspaceSession };
  const composioTools = yield* buildDualComposioTools({ sessions, runtime });

  const withToolTrace =
    (toolCallId: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Option.match(trace, {
        onNone: () => effect,
        onSome: (current) =>
          Effect.provideService(effect, CurrentAiTrace, childTraceContext(current, toolCallId)),
      });

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: FullReintersectToolkit,
    transformToolEffect: (effect, { toolCallId }) =>
      effect.pipe(
        Effect.provideService(CurrentUser, { memberId, orgId, userId }),
        Effect.provideService(AgentComposioSessions, sessions),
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

  const timing = yield* makeMessageTiming(uiMessages as AgentUIMessage[], startedAt);
  const turnScope = yield* Effect.scope;

  const agentTools = {
    ...composioTools,
    ...clientTools,
    ...tools,
    ...executeTools,
  };

  const openModelStream = (attempt: number) =>
    Effect.gen(function* () {
      const telemetryIntegrations = yield* agentTelemetryIntegrations({
        modelProvider,
        prompt: promptRef,
        spanName: "agent_step",
        properties: { attempt },
        modelParameters: { reasoning_effort: reasoningEffortToUse },
      });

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
      });

      return yield* toUIMessageStream<typeof agentTools, AgentUIMessage>({
        stream: failOnProviderErrorParts(fullStream),
        sendSources: true,
        sendReasoning: true,
        sendStart: true,
        sendFinish: true,
        originalMessages: uiMessages as AgentUIMessage[],
        generateMessageId: () => assistantMessageId ?? createId(),
        messageMetadata: ({ part }) =>
          Runtime.runSync(runtime)(recordStreamTiming({ part, timing })),
        runtime,
      });
    });

  const persisted = yield* Deferred.make<void, PersistAssistantResponseFailure>();

  const stream = yield* createUIMessageStream<AgentUIMessage, LayersProvidedByMainLive>({
    originalMessages: uiMessages as AgentUIMessage[],
    generateId: () => assistantMessageId ?? createId(),
    execute: (writer) =>
      runAgentStream({ writer, provider: modelProvider, openStream: openModelStream }).pipe(
        Effect.provideService(Scope.Scope, turnScope),
      ),
    onEnd: ({ responseMessage }) => {
      const summary = assistantResponseSummary(responseMessage);

      return setAiTraceOutput(summary.output, { error: summary.error }).pipe(
        Effect.zipRight(
          persistAssistantResponse({
            chatId,
            memberId,
            modelProvider,
            modelId,
            reasoningEffort: reasoningEffortToUse,
            streamId,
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
}, Effect.scoped);
