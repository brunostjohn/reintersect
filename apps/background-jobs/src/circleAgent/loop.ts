import type { AiGenerationError } from "@reintersect/effect/errors";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { GenerationObservability } from "#ai/generationObservability";
import type { MemorySubscriptionFallbackReason } from "#memory/types";
import type {
  CircleAgentLoopResult,
  CircleAgentModelRoute,
  RunCircleAgentLoopOptions,
} from "./loopTypes";
import { ModelProvider } from "@reintersect/database";
import { classifyGenerationCause, streamText } from "@reintersect/effect/ai";
import { hasToolCall, isStepCount } from "ai";
import { Clock, Effect, HashSet, Match, Option, Ref, Stream } from "effect";
import { routeAgentInstructions } from "#ai/agentInstructions";
import { failOnProviderErrorParts } from "#ai/agentStream";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { subscriptionAdapter } from "#ai/subscription/adapter";
import { withSubscriptionFailure } from "#memory/subscriptionExtraction";
import { CIRCLE_AGENT_LOOP_TIMEOUT, CIRCLE_AGENT_MAX_STEPS } from "./bounds";
import { CircleAgentModelFailedError, CircleAgentModelUnavailableError } from "./loopTypes";
import { circleAgentModelGap } from "./model";
import { CIRCLE_AGENT_PROMPT_VERSION } from "./prompt";

const CIRCLE_AGENT_PROMPT_REF = {
  name: "circle-agent",
  version: CIRCLE_AGENT_PROMPT_VERSION,
} satisfies AiPromptRef;

const CIRCLE_AGENT_OBSERVABILITY = {
  spanName: "circle_agent_turn",
  prompt: CIRCLE_AGENT_PROMPT_REF,
  properties: { feature: "circle-agent", max_steps: CIRCLE_AGENT_MAX_STEPS },
} satisfies GenerationObservability;

const CODEX_LOOP_PROVIDER_OPTIONS = { openai: { strictJsonSchema: false, store: false } };

const LOOP_START_MESSAGE = "The circle agent model could not start";

const LOOP_TIMEOUT_MESSAGE = "The circle agent model ran past the loop timeout";

interface LoopProgress {
  readonly steps: number;
  readonly toolCalls: number;
  readonly stopCalled: boolean;
}

const INITIAL_PROGRESS: LoopProgress = { steps: 0, toolCalls: 0, stopCalled: false };

interface StreamLoopOptions extends RunCircleAgentLoopOptions {
  readonly progress: Ref.Ref<LoopProgress>;
}

const streamLoop = Effect.fn("circleAgent.loop.stream")(function* ({
  route,
  instructions,
  message,
  tools,
  stopToolNames,
  progress,
}: StreamLoopOptions) {
  const routed = routeAgentInstructions(route.modelProvider, instructions);
  const stopTools = HashSet.fromIterable(stopToolNames);

  const settings = yield* subscriptionAdapter({
    instructions: routed.codexAdapter,
    model: route.model,
    modelProvider: route.modelProvider,
    reasoningEffort: route.reasoningEffort,
    timeout: CIRCLE_AGENT_LOOP_TIMEOUT,
    userId: route.userId,
  });
  const integrations = yield* agentTelemetryIntegrations({
    ...CIRCLE_AGENT_OBSERVABILITY,
    modelProvider: route.modelProvider,
    modelParameters: { reasoning_effort: route.reasoningEffort },
  });

  const { fullStream } = yield* streamText({
    ...settings,
    instructions: routed.stream,
    messages: [{ role: "user", content: [{ type: "text", text: message }] }],
    maxRetries: 0,
    providerOptions:
      route.modelProvider === ModelProvider.OpenAICodex
        ? { ...settings.providerOptions, ...CODEX_LOOP_PROVIDER_OPTIONS }
        : settings.providerOptions,
    tools,
    toolChoice: "required",
    toolOrder: [],
    stopWhen: [hasToolCall(...stopToolNames), isStepCount(CIRCLE_AGENT_MAX_STEPS)],
    telemetry: {
      isEnabled: true,
      functionId: CIRCLE_AGENT_OBSERVABILITY.spanName,
      recordInputs: false,
      recordOutputs: false,
      integrations,
    },
  });

  yield* Stream.runForEach(failOnProviderErrorParts(fullStream), (part) =>
    Match.value(part).pipe(
      Match.when({ type: "finish-step" }, () =>
        Ref.update(progress, (current) => ({ ...current, steps: current.steps + 1 })),
      ),
      Match.when({ type: "tool-call" }, ({ toolName }) =>
        Ref.update(progress, (current) => ({
          ...current,
          toolCalls: current.toolCalls + 1,
          stopCalled: current.stopCalled || HashSet.has(stopTools, toolName),
        })),
      ),
      Match.orElse(() => Effect.void),
    ),
  );
});

interface ModelFailureOptions {
  readonly reason: MemorySubscriptionFallbackReason;
  readonly timedOut: boolean;
  readonly route: CircleAgentModelRoute;
  readonly toolCalls: number;
}

const modelFailure = Effect.fn("circleAgent.loop.failure")(function* ({
  reason,
  timedOut,
  route,
  toolCalls,
}: ModelFailureOptions) {
  yield* Effect.annotateCurrentSpan({ "circle_agent.loop.failure_reason": reason });

  if (reason === "credentials_rejected") {
    return yield* new CircleAgentModelUnavailableError({ reason: "stale" });
  }

  if (timedOut) {
    return yield* new CircleAgentModelFailedError({
      reason: "model_timeout",
      provider: route.modelProvider,
      toolCalls,
    });
  }

  const gap = yield* circleAgentModelGap({
    userId: route.userId,
    provider: route.modelProvider,
  }).pipe(
    Effect.catchTag("PrismaConnectionError", () =>
      Effect.logWarning("The circle agent could not read the model sign-in state").pipe(
        Effect.as("none" as const),
      ),
    ),
  );

  if (gap === "stale") return yield* new CircleAgentModelUnavailableError({ reason: "stale" });

  return yield* new CircleAgentModelFailedError({
    reason: "model_failed",
    provider: route.modelProvider,
    toolCalls,
  });
});

interface FailureAfterToolsOptions {
  readonly error: AiGenerationError;
  readonly route: CircleAgentModelRoute;
  readonly toolCalls: number;
}

const failureAfterTools = Effect.fn("circleAgent.loop.failureAfterTools")(function* ({
  error,
  route,
  toolCalls,
}: FailureAfterToolsOptions) {
  const now = yield* Clock.currentTimeMillis;

  const cause = classifyGenerationCause({ cause: error.cause, provider: route.modelProvider, now });
  const credentialsRejected = Option.exists(
    cause,
    ({ _tag }) => _tag === "AIProviderCredentialsRejectedCause",
  );

  yield* Effect.logWarning("The circle agent model failed after a tool call", {
    provider: route.modelProvider,
    causeTag: Option.getOrElse(
      Option.map(cause, ({ _tag }) => _tag),
      () => error.cause._tag,
    ),
    toolCalls,
  });

  return yield* modelFailure({
    reason: credentialsRejected ? "credentials_rejected" : "unclassified",
    timedOut: false,
    route,
    toolCalls,
  });
});

export const runCircleAgentLoop = Effect.fn("circleAgent.loop")(function* (
  options: RunCircleAgentLoopOptions,
) {
  const { route } = options;
  const progress = yield* Ref.make(INITIAL_PROGRESS);

  const toolCallsSoFar = Effect.map(Ref.get(progress), (current) => current.toolCalls);

  const timedOut = yield* streamLoop({ ...options, progress }).pipe(
    Effect.scoped,
    Effect.as(Option.none<AiGenerationError>()),
    Effect.catchTag("AiGenerationError", (error) =>
      Effect.if(
        Effect.map(toolCallsSoFar, (made) => made > 0),
        {
          onTrue: () => Effect.succeed(Option.some(error)),
          onFalse: () => Effect.fail(error),
        },
      ),
    ),
    Effect.provide(route.services),
    withSubscriptionFailure({
      provider: route.modelProvider,
      startMessage: LOOP_START_MESSAGE,
      timeout: CIRCLE_AGENT_LOOP_TIMEOUT,
      timeoutMessage: LOOP_TIMEOUT_MESSAGE,
    }),
    Effect.timeout(CIRCLE_AGENT_LOOP_TIMEOUT),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeed(false),
        onSome: (error) =>
          Effect.flatMap(toolCallsSoFar, (made) =>
            failureAfterTools({ error, route, toolCalls: made }),
          ),
      }),
    ),
    Effect.catchTags({
      TimeoutException: () => Effect.succeed(true),
      MemorySubscriptionCallFailed: ({ reason, message }) =>
        Effect.flatMap(toolCallsSoFar, (made) =>
          modelFailure({
            reason,
            timedOut: message === LOOP_TIMEOUT_MESSAGE,
            route,
            toolCalls: made,
          }),
        ),
    }),
  );

  const { steps, toolCalls, stopCalled } = yield* Ref.get(progress);
  const exhausted = !stopCalled && (timedOut || steps >= CIRCLE_AGENT_MAX_STEPS);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.loop.steps": steps,
    "circle_agent.loop.tool_calls": toolCalls,
    "circle_agent.loop.exhausted": exhausted,
    "circle_agent.loop.timed_out": timedOut,
    "circle_agent.loop.model_provider": route.modelProvider,
    "circle_agent.loop.model": route.model.id,
  });

  return {
    steps,
    toolCalls,
    exhausted,
    modelProvider: route.modelProvider,
  } satisfies CircleAgentLoopResult;
});
