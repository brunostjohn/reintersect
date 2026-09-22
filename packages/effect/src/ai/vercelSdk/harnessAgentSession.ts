import type { HarnessV1BuiltinToolFiltering } from "@ai-sdk/harness";
import type {
  HarnessAgentSession as BaseHarnessAgentSession,
  HarnessAgentPrompt,
  HarnessAgentToolSpec,
} from "@ai-sdk/harness/agent";
import type { Context, ToolApprovalResponse } from "@ai-sdk/provider-utils";
import type { TelemetryOptions, ToolSet } from "ai";
import { Effect, Option } from "effect";
import { checkForAIErrorAndReturnTheRightCause } from "#ai/vercelSdk/errorCleanup";
import { streamTextResultToEffect } from "#ai/vercelSdk/streamTextResultToEffect";
import {
  AIHarnessAgentSessionCompactErrorCause,
  AIHarnessAgentSessionContinueTurnErrorCause,
  AIHarnessAgentSessionContinueTurnWaitDoneErrorCause,
  AIHarnessAgentSessionDestroyErrorCause,
  AIHarnessAgentSessionDetachErrorCause,
  AIHarnessAgentSessionPromptTurnErrorCause,
  AIHarnessAgentSessionPromptTurnWaitDoneErrorCause,
  AIHarnessAgentSessionStopErrorCause,
  AIHarnessAgentSessionSuspendTurnErrorCause,
} from "#errors/index";

export class HarnessAgentSession {
  #session: BaseHarnessAgentSession;

  constructor(session: BaseHarnessAgentSession) {
    this.#session = session;
  }

  get sessionId() {
    return this.#session.sessionId;
  }

  get isResume() {
    return this.#session.isResume;
  }

  get __session() {
    return this.#session;
  }

  compact(customInstructions?: string) {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.compact(customInstructions),
      catch: (e) =>
        checkForAIErrorAndReturnTheRightCause(
          e,
          new AIHarnessAgentSessionCompactErrorCause({
            message: "Failed to compact session",
            originalError: Option.some(e),
          }),
        ),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.compact"));
  }

  get detach() {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.detach(),
      catch: (e) =>
        checkForAIErrorAndReturnTheRightCause(
          e,
          new AIHarnessAgentSessionDetachErrorCause({
            message: "Failed to detach session",
            originalError: Option.some(e),
          }),
        ),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.detach"));
  }

  get stop() {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.stop(),
      catch: (e) =>
        checkForAIErrorAndReturnTheRightCause(
          e,
          new AIHarnessAgentSessionStopErrorCause({
            message: "Failed to stop session",
            originalError: Option.some(e),
          }),
        ),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.stop"));
  }

  get destroy() {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.destroy(),
      catch: (e) =>
        checkForAIErrorAndReturnTheRightCause(
          e,
          new AIHarnessAgentSessionDestroyErrorCause({
            message: "Failed to destroy session",
            originalError: Option.some(e),
          }),
        ),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.destroy"));
  }

  get suspendTurn() {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.suspendTurn(),
      catch: (e) =>
        checkForAIErrorAndReturnTheRightCause(
          e,
          new AIHarnessAgentSessionSuspendTurnErrorCause({
            message: "Failed to suspend turn",
            originalError: Option.some(e),
          }),
        ),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.suspendTurn"));
  }

  promptTurn<TOOLS extends ToolSet, RUNTIME_CONTEXT extends Context>(options: {
    prompt: HarnessAgentPrompt;
    instructions: string | undefined;
    tools: TOOLS;
    activeTools: ToolSet;
    toolSpecs: HarnessAgentToolSpec[];
    builtinToolFiltering: HarnessV1BuiltinToolFiltering | undefined;
    runtimeContext: RUNTIME_CONTEXT;
    telemetry: TelemetryOptions | undefined;
  }) {
    const session = this.#session;

    return Effect.gen(function* () {
      const controller = new AbortController();

      const { result, done } = yield* Effect.try({
        try: () =>
          session.promptTurn<TOOLS, RUNTIME_CONTEXT, never>({
            ...options,
            abortSignal: controller.signal,
            model: undefined,
            skills: [],
            responseFormat: undefined,
            output: undefined,
            callbacks: {},
            stopConditions: [],
          }),
        catch: (e) =>
          checkForAIErrorAndReturnTheRightCause(
            e,
            new AIHarnessAgentSessionPromptTurnErrorCause({
              message: "Failed to prompt turn",
              originalError: Option.some(e),
            }),
          ),
      });

      const newDone = Effect.tryPromise({
        try: () => done,
        catch: (e) =>
          checkForAIErrorAndReturnTheRightCause(
            e,
            new AIHarnessAgentSessionPromptTurnWaitDoneErrorCause({
              message: "Failed to continue turn",
              originalError: Option.some(e),
            }),
          ),
      }).pipe(Effect.withSpan("ai.harnessAgentSession.continueTurn"));

      yield* Effect.addFinalizer(() => Effect.sync(() => controller.abort()));

      return {
        result: streamTextResultToEffect(result),
        done: newDone,
      };
    });
  }

  continueTurn<TOOLS extends ToolSet, RUNTIME_CONTEXT extends Context>(options: {
    instructions: string | undefined;
    tools: TOOLS;
    activeTools: ToolSet;
    toolSpecs: HarnessAgentToolSpec[];
    builtinToolFiltering: HarnessV1BuiltinToolFiltering | undefined;
    runtimeContext: RUNTIME_CONTEXT;
    telemetry: TelemetryOptions | undefined;
    toolApprovalContinuations?: readonly ToolApprovalResponse[] | undefined;
  }) {
    const session = this.#session;

    return Effect.gen(function* () {
      const controller = new AbortController();

      const { result, done } = yield* Effect.try({
        try: () =>
          session.continueTurn<TOOLS, RUNTIME_CONTEXT, never>({
            ...options,
            abortSignal: controller.signal,
            model: undefined,
            skills: [],
            responseFormat: undefined,
            output: undefined,
            callbacks: {},
            stopConditions: [],
          }),
        catch: (e) =>
          checkForAIErrorAndReturnTheRightCause(
            e,
            new AIHarnessAgentSessionContinueTurnErrorCause({
              message: "Failed to continue turn",
              originalError: Option.some(e),
            }),
          ),
      });

      const newDone = Effect.tryPromise({
        try: () => done,
        catch: (e) =>
          checkForAIErrorAndReturnTheRightCause(
            e,
            new AIHarnessAgentSessionContinueTurnWaitDoneErrorCause({
              message: "Failed to continue turn",
              originalError: Option.some(e),
            }),
          ),
      }).pipe(Effect.withSpan("ai.harnessAgentSession.continueTurn"));

      yield* Effect.addFinalizer(() => Effect.sync(() => controller.abort()));

      return {
        result: streamTextResultToEffect(result),
        done: newDone,
      };
    });
  }
}
