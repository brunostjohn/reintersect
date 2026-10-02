import type { Context } from "@ai-sdk/provider-utils";
import type { AgentStreamParameters, ToolSet } from "ai";
import type { HarnessAgentCallExtensions } from "#ai/vercelSdk/types";
import {
  HarnessAgent as BaseHarnessAgent,
  type HarnessAgentAdapter,
  type HarnessAgentSettings,
  type HarnessAllTools,
} from "@ai-sdk/harness/agent";
import { Deferred, Effect, Exit, Option } from "effect";
import { checkForAIErrorAndReturnTheRightCause } from "#ai/vercelSdk/errorCleanup";
import { HarnessAgentSession } from "#ai/vercelSdk/harnessAgentSession";
import { streamTextResultToEffect } from "#ai/vercelSdk/streamTextResultToEffect";
import {
  AIHarnessAgentContinueStreamErrorCause,
  AIHarnessAgentCreateSessionErrorCause,
  AIHarnessAgentSteerErrorCause,
  AIHarnessAgentStreamErrorCause,
  AiGenerationError,
} from "#errors/index";

type ContinueOptions = Omit<
  Parameters<BaseHarnessAgent["continueStream"]>[0],
  "session" | "abortSignal"
> & { readonly session: HarnessAgentSession };

const scopeAbortSignal = Effect.gen(function* () {
  const signal = yield* Deferred.make<AbortSignal>();

  yield* Effect.forkScoped(
    Effect.async<never>((_resume, abortSignal) => {
      Deferred.unsafeDone(signal, Exit.succeed(abortSignal));
    }),
  );

  return yield* Deferred.await(signal);
});

export class HarnessAgent<
  THarness extends HarnessAgentAdapter<any> = HarnessAgentAdapter,
  TUserTools extends ToolSet = {},
  RUNTIME_CONTEXT extends Context = Context,
> {
  #harnessAgent: BaseHarnessAgent<THarness, TUserTools, RUNTIME_CONTEXT>;

  constructor(settings: HarnessAgentSettings<THarness, TUserTools, RUNTIME_CONTEXT>) {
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

  createSession(
    options?: Omit<
      NonNullable<
        Parameters<BaseHarnessAgent<THarness, TUserTools, RUNTIME_CONTEXT>["createSession"]>[0]
      >,
      "abortSignal"
    >,
  ) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: (abortSignal) => harnessAgent.createSession({ ...options, abortSignal }),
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
      Effect.map((session) => new HarnessAgentSession(session)),
      Effect.withSpan("ai.harnessAgent.createSession"),
    );
  }

  stream(
    options: AgentStreamParameters<never, HarnessAllTools<THarness, TUserTools>, RUNTIME_CONTEXT> &
      HarnessAgentCallExtensions,
  ) {
    const harnessAgent = this.#harnessAgent;

    return Effect.flatMap(scopeAbortSignal, (turnSignal) =>
      Effect.tryPromise({
        try: (signal) =>
          harnessAgent.stream({
            ...options,
            session: options.session.__session,
            abortSignal: AbortSignal.any([turnSignal, signal]),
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
      }),
    ).pipe(Effect.map(streamTextResultToEffect), Effect.withSpan("ai.harnessAgent.stream"));
  }

  continueStream(options: ContinueOptions) {
    const harnessAgent = this.#harnessAgent;

    return Effect.flatMap(scopeAbortSignal, (turnSignal) =>
      Effect.tryPromise({
        try: (signal) =>
          harnessAgent.continueStream({
            ...options,
            session: options.session.__session,
            abortSignal: AbortSignal.any([turnSignal, signal]),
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
      }),
    ).pipe(Effect.map(streamTextResultToEffect), Effect.withSpan("ai.harnessAgent.continueStream"));
  }

  steer(options: { readonly session: HarnessAgentSession; readonly text: string }) {
    const harnessAgent = this.#harnessAgent;

    return Effect.tryPromise({
      try: () =>
        harnessAgent.experimental_steer({ session: options.session.__session, text: options.text }),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentSteerErrorCause({
              message: "Failed to steer the running turn",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(Effect.withSpan("ai.harnessAgent.steer"));
  }
}
