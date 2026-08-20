import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { ModelMessage, UIMessage } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import type { LayersProvidedByMainLive } from "#layers";
import { DevToolsTelemetry } from "@ai-sdk/devtools";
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
  CurrentUser,
  Integrations,
  RedisClientService,
  ResumableStreams,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { isLoopFinished } from "ai";
import { Deferred, Effect, Either, Match, Runtime, Scope, Stream } from "effect";
import { AgentComposioSession } from "#ai/agentSession";
import { clientToolsSink } from "#ai/clientTools/sink";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { FullReintersectToolkit, FullReintersectToolkitLive } from "#ai/tools/reintersectToolkit";
import { IS_LOCAL_DEVELOPMENT } from "#instrumentEnvironment";
import { routeAgentInstructions } from "./agentInstructions";
import { failOnProviderErrorParts, runAgentStream } from "./agentStream";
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
  uiMessages: UIMessage[];
  modelMessages: ModelMessage[];
  compiledPrompt: string;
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
  uiMessages,
  modelMessages,
  compiledPrompt,
  reasoningEffortToUse,
  streamId,
  assistantMessageId,
  startedAt,
}: CreateAgentOptions) {
  const rs = yield* ResumableStreams;
  const composio = yield* Composio;
  const integrations = yield* Integrations;
  const redis = yield* RedisClientService;
  const runtime = yield* Effect.runtime<LayersProvidedByMainLive>();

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

  const freshness = yield* integrations.ensureFreshForMember({ memberId });

  yield* Effect.forEach(
    freshness,
    ({ provider, outcome }) =>
      Either.isLeft(outcome)
        ? Effect.logWarning("Could not refresh an integration before the agent run", {
            provider,
            errorTag: outcome.left._tag,
            causeTag: outcome.left.cause._tag,
          })
        : Effect.void,
    { discard: true },
  );

  const session = yield* composio.create(memberId, { manageConnections: false });
  const composioTools = yield* session.tools();

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: FullReintersectToolkit,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(CurrentUser, { memberId, orgId, userId }),
        Effect.provideService(AgentComposioSession, session),
      ),
    runtime,
  }).pipe(Effect.provide(FullReintersectToolkitLive));

  const timing = yield* makeMessageTiming(uiMessages as AgentUIMessage[], startedAt);
  const scope = yield* Effect.scope;

  const agentTools = {
    ...composioTools,
    ...clientTools,
    ...tools,
  };

  const openModelStream = Effect.gen(function* () {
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
        ...(IS_LOCAL_DEVELOPMENT && { integrations: [DevToolsTelemetry()] }),
      },
      reasoning: reasoningEffortToUse === "max" ? undefined : reasoningEffortToUse,
      tools: agentTools,
      stopWhen: isLoopFinished(),
    });

    return yield* toUIMessageStream<typeof agentTools, AgentUIMessage>({
      stream: failOnProviderErrorParts(fullStream),
      sendSources: true,
      sendReasoning: true,
      sendStart: true,
      sendFinish: true,
      originalMessages: uiMessages as AgentUIMessage[],
      generateMessageId: () => assistantMessageId ?? createId(),
      messageMetadata: ({ part }) => Runtime.runSync(runtime)(recordStreamTiming({ part, timing })),
      runtime,
    });
  });

  const persisted = yield* Deferred.make<void, PersistAssistantResponseFailure>();

  const stream = yield* createUIMessageStream<AgentUIMessage, LayersProvidedByMainLive>({
    originalMessages: uiMessages as AgentUIMessage[],
    generateId: () => assistantMessageId ?? createId(),
    execute: (writer) =>
      runAgentStream({ writer, provider: modelProvider, openStream: openModelStream }).pipe(
        Effect.provideService(Scope.Scope, scope),
      ),
    onEnd: ({ responseMessage }) =>
      persistAssistantResponse({
        chatId,
        memberId,
        modelProvider,
        modelId,
        reasoningEffort: reasoningEffortToUse,
        responseMessage,
      }).pipe(
        Effect.tapError((error) =>
          Effect.logError("Failed to persist the agent response message", error),
        ),
        Effect.intoDeferred(persisted),
        Effect.asVoid,
      ),
    runtime,
  });

  const oneShot = redis.oneShot(streamId);

  const resumableStream = yield* resumable.create(stream, streamId);

  yield* oneShot.send;

  yield* Stream.run(resumableStream, clientToolsSink);
  yield* Deferred.await(persisted);
}, Effect.scoped);
