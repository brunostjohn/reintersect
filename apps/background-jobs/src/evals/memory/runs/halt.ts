import type { AIProviderUsageLimitReachedCause } from "@reintersect/effect/errors";
import { AiGenerationError, LocalModelCredentialsStaleError } from "@reintersect/effect/errors";
import { Effect, Option, Ref } from "effect";

export type MemoryEvalHaltKind = "usage_limit" | "stale_credentials";

export interface MemoryEvalHaltReason {
  readonly kind: MemoryEvalHaltKind;
  readonly provider: string;
  readonly message: string;
  readonly resetsAt: Date | null;
}

export interface MemoryEvalHalt {
  readonly check: Effect.Effect<Option.Option<MemoryEvalHaltReason>>;
  readonly signal: (reason: MemoryEvalHaltReason) => Effect.Effect<void>;
}

type MemoryEvalUsageLimitError = AiGenerationError & {
  readonly cause: AIProviderUsageLimitReachedCause;
};

export const makeMemoryEvalHalt = Effect.fn("evals.memory.halt")(function* () {
  const halted = yield* Ref.make(Option.none<MemoryEvalHaltReason>());

  return {
    check: Ref.get(halted),
    signal: (reason: MemoryEvalHaltReason) =>
      Ref.update(
        halted,
        Option.orElse(() => Option.some(reason)),
      ),
  } satisfies MemoryEvalHalt;
});

export const MEMORY_EVAL_NO_HALT: MemoryEvalHalt = {
  check: Effect.succeedNone,
  signal: () => Effect.void,
};

export const isMemoryEvalUsageLimit = (error: unknown): error is MemoryEvalUsageLimitError =>
  error instanceof AiGenerationError && error.cause._tag === "AIProviderUsageLimitReachedCause";

export const isMemoryEvalStaleCredentials = (
  error: unknown,
): error is LocalModelCredentialsStaleError => error instanceof LocalModelCredentialsStaleError;

export const memoryEvalHaltReason = (error: unknown): Option.Option<MemoryEvalHaltReason> => {
  if (isMemoryEvalUsageLimit(error)) {
    return Option.some({
      kind: "usage_limit",
      provider: error.cause.provider,
      message: error.cause.message,
      resetsAt: Option.getOrNull(Option.map(error.cause.resetsAt, (millis) => new Date(millis))),
    });
  }
  if (isMemoryEvalStaleCredentials(error)) {
    return Option.some({
      kind: "stale_credentials",
      provider: error.provider,
      message: error.message,
      resetsAt: null,
    });
  }

  return Option.none();
};

export const memoryEvalUsageLimitFallback = (provider: string): MemoryEvalHaltReason => ({
  kind: "usage_limit",
  provider,
  message: `the ${provider} call fell back to OpenRouter on a usage limit`,
  resetsAt: null,
});
