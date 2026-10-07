import type { ModelMessage } from "ai";
import type { CompactedMessages } from "#ai/compaction/index";
import type { SteerBoundarySignal } from "#ai/splitSteerSegments";
import type { SteeredInjection } from "#ai/steeredMessages";
import type { AgentTurn } from "#ai/types";
import type { AgentUIMessage } from "#exports/ai/index";
import { streamText, toUIMessageStream } from "@reintersect/effect/ai";
import { hasToolCall, isLoopFinished } from "ai";
import { Effect, Option, Ref, Runtime, Stream } from "effect";
import { failOnProviderErrorParts } from "#ai/agentStream";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { withTrailingCacheBreakpoint } from "#ai/cacheBreakpoints";
import { maybeCompactContext, summarizeCompaction } from "#ai/compaction/index";
import { observeExecuteSignals } from "#ai/executeDeclaration";
import { maybeMemoryBlock, maybeRepositoryTopUp } from "#ai/memoryBlock";
import { withMemoryBlock } from "#ai/memoryBlockQuery";
import { sanitizeCodingUIStream } from "#ai/sanitizeCodingUIStream";
import {
  armSegmentBoundary,
  disarmSegmentBoundary,
  splitSteerSegments,
} from "#ai/splitSteerSegments";
import { claimSteeredInjection } from "#ai/steeredMessages";
import { recordStreamTiming } from "#ai/streamTiming";
import { streamErrorMessage } from "#ai/toolErrorText";
import { releaseSteerInjectClaims } from "#exports/services/messageQueue";

const AGENT_STREAM_MAX_REQUEST_RETRIES = 2;

export interface OpenAgentModelStreamOptions {
  readonly turn: AgentTurn;
  readonly attempt: number;
}

export const openAgentModelStream = ({ turn, attempt }: OpenAgentModelStreamOptions) =>
  Effect.gen(function* () {
    const { user, chatId, streamId, modelProvider, modelId, request, refs, context } = turn;
    const { memberId } = user;
    const { agentTools, codingToolNames } = request.toolsets;

    const telemetryIntegrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: turn.promptRef,
      spanName: "agent_step",
      properties: { attempt },
      modelParameters: { reasoning_effort: turn.reasoningEffort },
    });
    const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());

    yield* releaseSteerInjectClaims(chatId, streamId).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to release steer inject claims", { cause, chatId }),
      ),
      Effect.provide(turn.runtime.context),
    );

    const { fullStream } = yield* streamText({
      model: request.adapter(modelId),
      instructions: request.instructions,
      messages: withTrailingCacheBreakpoint(turn.modelMessages),
      maxRetries: AGENT_STREAM_MAX_REQUEST_RETRIES,
      telemetry: {
        isEnabled: true,
        functionId: "generateAgent",
        recordInputs: false,
        recordOutputs: false,
        integrations: telemetryIntegrations,
      },
      reasoning: request.reasoning,
      tools: agentTools,
      toolOrder: [],
      providerOptions: request.providerOptions,
      stopWhen: [isLoopFinished(), hasToolCall("TaskComplete", "TaskFailed")],
      prepareStep: async ({ messages, steps }) => {
        const currentCommitInitiator = await Ref.get(refs.commitInitiator).pipe(
          Runtime.runPromise(turn.turnRuntime),
        );
        const compacted = await maybeCompactContext({
          state: refs.compactionState,
          conversationId: chatId,
          contextWindow: turn.contextWindow,
          sensitiveValues: context.sensitiveValues,
          attributeSenders: turn.attributeSenders,
          codingEnabled: turn.codingEnabled,
          user,
          uiMessages: turn.uiMessages,
          messages,
          lastStepUsage: steps.at(-1)?.usage,
          placement: {
            stepNumber: steps.length,
            assistantMessageId: turn.replyMessageId,
            beginSegment: armSegmentBoundary({
              boundary,
              reason: "compaction",
              triggeredById: currentCommitInitiator ?? memberId,
            }),
            abandonSegment: disarmSegmentBoundary({ boundary }),
          },
          summarize: (history) =>
            summarizeCompaction({ source: { live: request.liveCompaction }, messages: history }),
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Context compaction check failed", { cause, chatId }).pipe(
              Effect.as(Option.none<CompactedMessages>()),
            ),
          ),
          Runtime.runPromise(turn.turnRuntime),
        );

        const steered = await claimSteeredInjection({
          conversationId: chatId,
          streamId,
          attributeSenders: turn.attributeSenders,
          codingEnabled: turn.codingEnabled,
          modelDetails: turn.modelDetails,
          user,
        }).pipe(
          Effect.tap(({ attributionMemberId: sender }) =>
            Ref.update(refs.commitInitiator, (current) => sender ?? current),
          ),
          Effect.tap(({ messages: injectedMessages, attributionMemberId: sender }) =>
            Effect.when(
              armSegmentBoundary({
                boundary,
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
          Runtime.runPromise(turn.turnRuntime),
        );

        const memoryBlock = await maybeMemoryBlock({
          circleLabels: context.memory.circleLabels,
          context: turn.memoryToolContext,
          conversationId: chatId,
          messages,
          repositoryLabels: context.memory.repositories.map(({ label }) => label),
          state: refs.memoryState,
          stepNumber: steps.length,
          subject: user,
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not prepare the memory block", { cause, chatId }).pipe(
              Effect.as(Option.none<string>()),
            ),
          ),
          Runtime.runPromise(turn.turnRuntime),
        );

        const topUp = await Effect.if(context.memoryAvailable, {
          onTrue: () =>
            maybeRepositoryTopUp({
              context: turn.memoryToolContext,
              conversationId: chatId,
              messages,
              stepNumber: steps.length,
              subject: user,
            }),
          onFalse: () => Effect.succeed(Option.none<ModelMessage>()),
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not top up repository memory", { cause, chatId }).pipe(
              Effect.as(Option.none<ModelMessage>()),
            ),
          ),
          Runtime.runPromise(turn.turnRuntime),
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

        await Ref.set(refs.lastPreparedMessages, prepared).pipe(
          Runtime.runPromise(turn.turnRuntime),
        );

        return { messages: prepared };
      },
      onStepEnd: async ({ response }) => {
        await Ref.get(refs.lastPreparedMessages).pipe(
          Effect.flatMap((prepared) =>
            Ref.set(refs.declarationContext, [...prepared, ...response.messages]),
          ),
          Runtime.runPromise(turn.turnRuntime),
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
      originalMessages: turn.uiMessages,
      generateMessageId: () => turn.replyMessageId,
      messageMetadata: ({ part }) =>
        Runtime.runSync(turn.runtime)(recordStreamTiming({ part, meta: refs.meta })),
      runtime: turn.runtime,
    });

    const observed = observeExecuteSignals(refs.executeSignals)(uiStream);

    const sanitized = turn.codingEnabled
      ? sanitizeCodingUIStream(observed, codingToolNames, context.sensitiveValues)
      : observed;

    return splitSteerSegments(sanitized, {
      chatId,
      modelProvider,
      modelId,
      reasoningEffort: turn.reasoningEffort,
      boundary,
      currentReplyMessageId: refs.currentReplyMessageId,
      seedMessage: turn.seedMessage,
      writer: refs.transcript,
      segmentStepOffset: refs.segmentStepOffset,
    }).pipe(Stream.provideContext(turn.turnRuntime.context));
  });
