import type { HarnessAgentSession as BaseHarnessAgentSession } from "@ai-sdk/harness/agent";
import { Effect, Option } from "effect";
import { checkForAIErrorAndReturnTheRightCause } from "#ai/vercelSdk/errorCleanup";
import {
  AIHarnessAgentSessionDestroyErrorCause,
  AIHarnessAgentSessionDetachErrorCause,
  AiGenerationError,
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

  hasUnfinishedTurn() {
    return this.#session.hasUnfinishedTurn();
  }

  get detach() {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.detach(),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentSessionDetachErrorCause({
              message: "Failed to detach session",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.detach"));
  }

  get destroy() {
    const session = this.#session;

    return Effect.tryPromise({
      try: () => session.destroy(),
      catch: (error) =>
        new AiGenerationError({
          cause: checkForAIErrorAndReturnTheRightCause(
            error,
            new AIHarnessAgentSessionDestroyErrorCause({
              message: "Failed to destroy session",
              originalError: Option.some(error),
            }),
          ),
        }),
    }).pipe(Effect.withSpan("ai.harnessAgentSession.destroy"));
  }
}
