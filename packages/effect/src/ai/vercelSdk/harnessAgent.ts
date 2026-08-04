import type { Context } from "@ai-sdk/provider-utils";
import type { AgentCallParameters, AgentStreamParameters, ToolSet } from "ai";
import type { HarnessAgentCallExtensions } from "#ai/vercelSdk/types";
import {
  HarnessAgent as BaseHarnessAgent,
  type HarnessAgentAdapter,
  type HarnessAgentContinueTurnState,
  type HarnessAgentResumeSessionState,
  type HarnessAgentSettings,
  type HarnessAgentToolApprovalContinuation,
  type HarnessAllTools,
} from "@ai-sdk/harness/agent";
import { Effect, Option } from "effect";
import { checkForAIErrorAndReturnTheRightCause } from "#ai/vercelSdk/errorCleanup";
import { HarnessAgentSession } from "#ai/vercelSdk/harnessAgentSession";
import { streamTextResultToEffect } from "#ai/vercelSdk/streamTextResultToEffect";
import {
  AIHarnessAgentContinueGenerateErrorCause,
  AIHarnessAgentContinueStreamErrorCause,
  AIHarnessAgentCreateSessionErrorCause,
  AIHarnessAgentGenerateErrorCause,
  AIHarnessAgentStreamErrorCause,
  AiGenerationError,
} from "#errors/index";

export class HarnessAgent<
  THarness extends HarnessAgentAdapter<any> = HarnessAgentAdapter,
  TUserTools extends ToolSet = {},
  RUNTIME_CONTEXT extends Context = Context,
> {
  #harnessAgent: BaseHarnessAgent<THarness, TUserTools, RUNTIME_CONTEXT>;

  constructor(settings: HarnessAgentSettings<THarness, TUserTools>) {
    this.#harnessAgent = new BaseHarnessAgent<THarness, TUserTools, RUNTIME_CONTEXT>(settings);
  }

  get version() {
    return this.#harnessAgent.version;
  }

  get id() {
    return this.#harnessAgent.id;
  }

  get harnessId() {
    return this.#harnessAgent.harnessId;
  }

  get tools() {
    return this.#harnessAgent.tools;
  }

  createSession(options?: {
    /**
     * Optional stable identifier for the underlying sandbox/session.
     * When omitted the agent generates one. Supply the original
     * `session.sessionId` together with `resumeFrom` to reattach a
     * previously ended session across processes.
     */
    sessionId?: string;
    /**
     * Resume payload returned by a prior `session.detach()` or
     * `session.stop()`. Must be accompanied by the original `sessionId`; the
     * framework validates it against `harness.lifecycleStateSchema` before
     * handing it to the adapter.
     */
    resumeFrom?: HarnessAgentResumeSessionState;
    /**
     * Continuation payload returned by a prior `session.suspendTurn()`. Must be
     * accompanied by the original `sessionId`; the framework validates it before
     * handing it to the adapter.
     */
    continueFrom?: HarnessAgentContinueTurnState;
  }) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: (signal) =>
        harnessAgent.createSession({
          ...options,
          abortSignal: signal,
        }),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentCreateSessionErrorCause({
              message: "Failed to create session",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(
      Effect.andThen((s) => new HarnessAgentSession(s)),
      Effect.withSpan("ai.harnessAgent.createSession"),
    );
  }

  generate(
    options: AgentCallParameters<never, HarnessAllTools<THarness, TUserTools>, RUNTIME_CONTEXT> &
      HarnessAgentCallExtensions,
  ) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: (signal) =>
        harnessAgent.generate({
          abortSignal: signal,
          ...options,
        }),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentGenerateErrorCause({
              message: "Failed to generate",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(Effect.withSpan("ai.harnessAgent.generate"));
  }

  stream(
    options: AgentStreamParameters<never, HarnessAllTools<THarness, TUserTools>, RUNTIME_CONTEXT> &
      HarnessAgentCallExtensions,
  ) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: (signal) =>
        harnessAgent.stream({
          ...options,
          abortSignal: signal,
        }),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentStreamErrorCause({
              message: "Failed to stream",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(
      Effect.andThen((r) => streamTextResultToEffect(r)),
      Effect.withSpan("ai.harnessAgent.stream"),
    );
  }

  continueGenerate(options: {
    session: HarnessAgentSession;
    toolApprovalContinuations?: readonly HarnessAgentToolApprovalContinuation[];
  }) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: (signal) =>
        harnessAgent.continueGenerate({
          ...options,
          abortSignal: signal,
          session: options.session.__session,
        }),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentContinueGenerateErrorCause({
              message: "Failed to continue generate",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(Effect.withSpan("ai.harnessAgent.continueGenerate"));
  }

  continueStream(options: {
    session: HarnessAgentSession;
    toolApprovalContinuations?: readonly HarnessAgentToolApprovalContinuation[];
  }) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: (signal) =>
        harnessAgent.continueStream({
          ...options,
          session: options.session.__session,
          abortSignal: signal,
        }),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentContinueStreamErrorCause({
              message: "Failed to continue stream",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(
      Effect.andThen((r) => streamTextResultToEffect(r)),
      Effect.withSpan("ai.harnessAgent.continueStream"),
    );
  }
}
