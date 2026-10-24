import type { AiGenerationError } from "@reintersect/effect/errors";
import type { MemorySubscriptionFallbackReason } from "#memory/types";
import type {
  CircleAgentLoopProgress,
  CircleAgentLoopResult,
  CircleAgentModelRoute,
  RunCircleAgentLoopOptions,
  RunCircleAgentOutcomeLoopOptions,
} from "./loopTypes";
import { classifyGenerationCause } from "@reintersect/effect/ai";
import { Clock, Effect, Either, Match, Option, pipe, Ref, Schema } from "effect";
import { withSubscriptionFailure } from "#memory/subscriptionExtraction";
import { CIRCLE_AGENT_MAX_STEPS } from "./bounds";
import { endedWithoutTool, streamCircleAgentLoop } from "./loopStream";
import {
  CircleAgentModelFailedError,
  CircleAgentModelUnavailableError,
  CircleAgentPoolAccountFailedError,
  CircleAgentPoolAccountFailureReason,
} from "./loopTypes";
import { circleAgentModelGap } from "./model";

const LOOP_START_MESSAGE = "The circle agent model could not start";

const INITIAL_PROGRESS: CircleAgentLoopProgress = {
  steps: 0,
  toolCalls: 0,
  stepToolCalls: 0,
  stopCalled: false,
  nudged: false,
};

interface ModelFailureOptions {
  readonly reason: MemorySubscriptionFallbackReason;
  readonly route: CircleAgentModelRoute;
  readonly progress: CircleAgentLoopProgress;
}

const poolAccountFailure = Option.liftPredicate(Schema.is(CircleAgentPoolAccountFailureReason));

const poolModelFailure = ({ reason, route, progress: { steps, toolCalls } }: ModelFailureOptions) =>
  pipe(
    Option.all({ reason: poolAccountFailure(reason), accountId: route.accountId }),
    Option.filter(() => toolCalls === 0),
    Option.match({
      onSome: ({ reason: failed, accountId }) =>
        Effect.fail(
          new CircleAgentPoolAccountFailedError({
            reason: failed,
            provider: route.modelProvider,
            accountId,
            steps,
          }),
        ),
      onNone: () =>
        Effect.fail(
          new CircleAgentModelFailedError({
            reason: "model_failed",
            provider: route.modelProvider,
            steps,
            toolCalls,
          }),
        ),
    }),
  );

const modelFailure = Effect.fn("circleAgent.loop.failure")(function* (
  options: ModelFailureOptions,
) {
  const { reason, route, progress } = options;

  yield* Effect.annotateCurrentSpan({ "circle_agent.loop.failure_reason": reason });

  if (route.modelOwner !== "member") return yield* poolModelFailure(options);

  if (reason === "credentials_rejected") {
    return yield* new CircleAgentModelUnavailableError({ reason: "stale" });
  }

  const gap = yield* circleAgentModelGap({
    owner: route.owner,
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
    steps: progress.steps,
    toolCalls: progress.toolCalls,
  });
});

interface FailureAfterToolsOptions {
  readonly error: AiGenerationError;
  readonly route: CircleAgentModelRoute;
  readonly progress: CircleAgentLoopProgress;
}

const failureAfterTools = Effect.fn("circleAgent.loop.failureAfterTools")(function* ({
  error,
  route,
  progress,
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
    toolCalls: progress.toolCalls,
  });

  return yield* modelFailure({
    reason: credentialsRejected ? "credentials_rejected" : "unclassified",
    route,
    progress,
  });
});

interface UnansweredOptions {
  readonly route: CircleAgentModelRoute;
  readonly progress: CircleAgentLoopProgress;
}

const unanswered = Effect.fn("circleAgent.loop.unanswered")(function* ({
  route,
  progress,
}: UnansweredOptions) {
  yield* Effect.logWarning("The circle agent model ended a step without calling a tool", {
    provider: route.modelProvider,
    steps: progress.steps,
    toolCalls: progress.toolCalls,
    nudged: progress.nudged,
  });

  return yield* modelFailure({ reason: "unclassified", route, progress });
});

export const runCircleAgentLoop = Effect.fn("circleAgent.loop")(function* (
  options: RunCircleAgentLoopOptions,
) {
  const { route } = options;
  const progress = yield* Ref.make(INITIAL_PROGRESS);

  const toolCallsSoFar = Effect.map(Ref.get(progress), (current) => current.toolCalls);

  yield* streamCircleAgentLoop({ ...options, progress }).pipe(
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
    withSubscriptionFailure({ provider: route.modelProvider, startMessage: LOOP_START_MESSAGE }),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (error) =>
          Effect.flatMap(Ref.get(progress), (current) =>
            failureAfterTools({ error, route, progress: current }),
          ),
      }),
    ),
    Effect.catchTag("MemorySubscriptionCallFailed", ({ reason }) =>
      Effect.flatMap(Ref.get(progress), (current) =>
        modelFailure({ reason, route, progress: current }),
      ),
    ),
  );

  const ended = yield* Ref.get(progress);
  const { steps, toolCalls, stopCalled, nudged } = ended;
  const exhausted = !stopCalled && steps >= CIRCLE_AGENT_MAX_STEPS;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.loop.steps": steps,
    "circle_agent.loop.tool_calls": toolCalls,
    "circle_agent.loop.exhausted": exhausted,
    "circle_agent.loop.nudged": nudged,
    "circle_agent.loop.model_provider": route.modelProvider,
    "circle_agent.loop.model": route.model.id,
  });

  if (endedWithoutTool(ended)) return yield* unanswered({ route, progress: ended });

  return {
    steps,
    toolCalls,
    exhausted,
    modelProvider: route.modelProvider,
  } satisfies CircleAgentLoopResult;
});

const failedLoop = (
  error:
    | CircleAgentModelFailedError
    | CircleAgentModelUnavailableError
    | CircleAgentPoolAccountFailedError,
  route: CircleAgentModelRoute,
): CircleAgentLoopResult =>
  Match.value(error).pipe(
    Match.tag("CircleAgentModelFailedError", ({ provider, steps, toolCalls }) => ({
      steps,
      toolCalls,
      exhausted: false,
      modelProvider: provider,
    })),
    Match.tag("CircleAgentPoolAccountFailedError", ({ provider, steps }) => ({
      steps,
      toolCalls: 0,
      exhausted: false,
      modelProvider: provider,
    })),
    Match.tag("CircleAgentModelUnavailableError", () => ({
      steps: 0,
      toolCalls: 0,
      exhausted: false,
      modelProvider: route.modelProvider,
    })),
    Match.exhaustive,
  );

export const runCircleAgentOutcomeLoop = Effect.fn("circleAgent.outcomeLoop")(function* ({
  choice,
  ...options
}: RunCircleAgentOutcomeLoopOptions) {
  const loop = yield* runCircleAgentLoop(options).pipe(Effect.either);
  const chosen = yield* choice;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.loop.failed": Either.isLeft(loop),
    "circle_agent.loop.chosen": Option.isSome(chosen),
  });

  return yield* Either.match(loop, {
    onRight: (result) => Effect.succeed({ loop: result, choice: chosen }),
    onLeft: (error) =>
      Option.match(chosen, {
        onNone: () => Effect.fail(error),
        onSome: () => Effect.succeed({ loop: failedLoop(error, options.route), choice: chosen }),
      }),
  });
});
