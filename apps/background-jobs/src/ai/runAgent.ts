import type {
  AgentConversationPurpose,
  ModelDetails,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import type { AgentTurnResult, AiPromptRef } from "@reintersect/effect/services";
import type { Instructions, ModelMessage, UIMessage } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { DeclarationSegmentResult, ExecuteSignals } from "#ai/executeDeclaration";
import type {
  AgentMemoryToolContextValue,
  AgentTurnMemoryRecord,
} from "#ai/tools/conversationContext";
import type { AgentTurn, AgentTurnServices } from "#ai/types";
import type { DirectRunScope } from "#dmExtras/agent/runScope";
import type { AgentUIMessage } from "#exports/ai/index";
import { ModelProvider } from "@reintersect/database";
import {
  claudeCodeProviderOptions,
  codexProviderOptions,
  createClaudeCode,
  createCodex,
  createUIMessageStream,
} from "@reintersect/effect/ai";
import {
  CredentialOwner,
  CurrentAiTrace,
  currentAiTrace,
  RedisClientService,
  ResumableStreams,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Effect, Match, Option, Ref, Runtime, Scope } from "effect";
import { replyAgentTurn } from "#ai/agentReplyTurn";
import { makeAgentToolsets } from "#ai/agentToolsets";
import { makeCompactionState } from "#ai/compaction/index";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { makeMemoryBlockState } from "#ai/memoryBlock";
import { loadOwnAgentAppBuilder } from "#ai/tools/appBuilder/index";
import { makeTranscriptWriter, stampStreamCursors } from "#ai/transcript/index";
import { routeAgentInstructions } from "./agentInstructions";
import { loadAgentTurnContext } from "./agentTurnContext";
import { definitionOnly } from "./cacheBreakpoints";
import { startCodingTurn } from "./codingTurnLifecycle";
import { prepareReplyMessage } from "./replyMessage";
import { makeReplySettlement } from "./replySettlement";
import { makeMessageTiming } from "./streamTiming";
import { streamErrorMessage } from "./toolErrorText";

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
  directRun: Option.Option<DirectRunScope>;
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
  directRun,
}: CreateAgentOptions) {
  const rs = yield* ResumableStreams;
  const redis = yield* RedisClientService;
  const runtime = yield* Effect.runtime<AgentTurnServices>();
  const scope = yield* Effect.scope;

  const commitInitiator = yield* Ref.make(attributionMemberId);
  const trace = yield* currentAiTrace;
  const user = { memberId, orgId, userId };
  const agentMessages = uiMessages as AgentUIMessage[];

  const {
    replyMessageId,
    startedAt: replyStartedAt,
    seedMessage,
    seed,
  } = yield* prepareReplyMessage({
    chatId,
    memberId,
    uiMessages: agentMessages,
    assistantMessageId,
    startedAt,
    modelProvider,
    modelId,
    reasoningEffort: reasoningEffortToUse,
  });
  const currentReplyMessageId = yield* Ref.make(replyMessageId);
  const appBuilder = yield* loadOwnAgentAppBuilder({
    user,
    conversationId: chatId,
    codingEnabled,
  });
  const codingConversationContext = {
    conversationId: chatId,
    attributionMemberId: commitInitiator,
    triggeringUserMessageId,
    assistantMessageId: currentReplyMessageId,
    ...Option.match(appBuilder.sandbox, {
      onNone: () => ({}),
      onSome: (access) => ({ appBuilder: access, pushRules: access.rules }),
    }),
  };

  yield* startCodingTurn({
    conversationId: chatId,
    repositoryIds: continuationRepositoryIds,
    user,
    codingContext: codingConversationContext,
  }).pipe(Effect.when(() => codingEnabled));

  const turnContext = yield* loadAgentTurnContext({
    codingEnabled,
    chatId,
    continuationRepositoryIds,
    contextMessages: modelMessages,
    initiatedFromPostId,
    purpose,
    user,
  });

  const memoryState = yield* makeMemoryBlockState;
  const memoryScopes = yield* Ref.make(turnContext.memory.allowedScopes);

  const memoryToolContext: AgentMemoryToolContextValue = {
    allowedScopes: memoryScopes,
    privateConversation: turnContext.privateConversation,
    participantMemberIds: turnContext.memory.participantMemberIds,
    triggeringUserMessageId,
    assistantMessageId: currentReplyMessageId,
    attributionMemberId: commitInitiator,
    record: memoryRecord,
    sensitiveValues: turnContext.sensitiveValues,
    codingEnabled,
    connectedCircle: turnContext.memory.connectedCircle,
    repositories: turnContext.memory.repositories,
  };
  const appBuilderSection = Option.match(appBuilder.instructions, {
    onNone: () => "",
    onSome: (section) => `\n\n${section}`,
  });
  const providerInstructions = routeAgentInstructions(
    modelProvider,
    `${compiledPrompt}${turnContext.promptSuffix}${appBuilderSection}`,
  );

  const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

  const adapter = yield* Effect.if(
    fixtureModels && UserModelCredentials.isFixtureModelId(modelId),
    {
      onTrue: () => Effect.succeed(createFixtureAdapter()),
      onFalse: () =>
        Match.value(modelProvider).pipe(
          Match.when(Match.is(ModelProvider.OpenAICodex), () =>
            createCodex(CredentialOwner.User({ userId }), {
              reasoningEffort:
                reasoningEffortToUse ?? modelDetails.defaultReasoningEffort ?? "medium",
              reasoningSummary: "detailed",
              instructions: providerInstructions.codexAdapter,
              sessionId: chatId,
              model: modelDetails,
            }),
          ),
          Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
            createClaudeCode(CredentialOwner.User({ userId }), { runtime, affinityKey: chatId }),
          ),
          Match.option,
          Effect.flatten,
        ),
    },
  );

  const turnRuntime: Runtime.Runtime<AgentTurnServices> = Option.match(trace, {
    onNone: () => runtime,
    onSome: (current) => Runtime.provideService(runtime, CurrentAiTrace, current),
  });

  const toolsets = yield* makeAgentToolsets({
    user,
    chatId,
    purpose,
    codingEnabled,
    modelDetails,
    turnContext,
    memoryToolContext,
    codingConversationContext,
    trace,
    runtime,
    turnRuntime,
    direct: directRun,
    appBuilderTools: appBuilder.tools,
    hostedRepositories: appBuilder.enabled,
  });

  const meta = yield* makeMessageTiming(agentMessages, replyStartedAt);
  const segmentStepOffset = yield* Ref.make(0);
  const compactionState = yield* makeCompactionState;
  const executeSignals: ExecuteSignals = {
    declared: yield* Ref.make(false),
    awaitingClient: yield* Ref.make(false),
  };
  const lastPreparedMessages = yield* Ref.make<readonly ModelMessage[]>(modelMessages);
  const declarationContext = yield* Ref.make<readonly ModelMessage[]>(modelMessages);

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

  const transcript = yield* makeTranscriptWriter({ conversationId: chatId, streamId });

  yield* Effect.when(transcript.reopen(replyMessageId), () => seedMessage !== undefined);

  const turn: AgentTurn = {
    user,
    chatId,
    streamId,
    purpose,
    modelProvider,
    modelId,
    modelDetails,
    reasoningEffort: reasoningEffortToUse,
    contextWindow,
    promptRef,
    attributeSenders,
    codingEnabled,
    uiMessages: agentMessages,
    modelMessages,
    replyMessageId,
    seedMessage,
    context: turnContext,
    memoryToolContext,
    codingConversationContext,
    request: {
      adapter,
      instructions,
      reasoning,
      providerOptions,
      toolsets,
      liveCompaction: {
        modelProvider,
        model: adapter(modelId),
        modelId,
        instructions,
        tools: definitionOnly(toolsets.agentTools),
        reasoning,
        providerOptions,
      },
    },
    refs: {
      commitInitiator,
      currentReplyMessageId,
      segmentStepOffset,
      executeSignals,
      lastPreparedMessages,
      declarationContext,
      compactionState,
      memoryState,
      meta,
      transcript,
    },
    runtime,
    turnRuntime,
  };

  const settlement = yield* makeReplySettlement({
    agent: "reintersect",
    chatId,
    streamId,
    memberId,
    purpose,
    replyMessageId,
    seedMessage,
    turnResult,
    streamEnd,
    transcript,
  });

  const stream = yield* createUIMessageStream<AgentUIMessage, AgentTurnServices>({
    originalMessages: agentMessages,
    generateId: () => replyMessageId,
    onError: streamErrorMessage,
    execute: (writer) =>
      replyAgentTurn({
        turn,
        writer: settlement.following(writer),
        streamEnd,
        nudgeResult,
      }).pipe(Effect.provideService(Scope.Scope, scope)),
    onStepEnd: settlement.onStepEnd,
    onEnd: settlement.onEnd,
    runtime,
  });

  const oneShot = redis.oneShot(streamId);

  const resumableStream = yield* rs
    .forAI<AgentUIMessage>()
    .create(stampStreamCursors({ stream, seed }), streamId);

  yield* oneShot.send;

  yield* settlement.settle(resumableStream);
}, Effect.scoped);
