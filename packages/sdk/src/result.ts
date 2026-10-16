import type { ReintersectResult, RunEffectResultOptions, RunPromiseResultOptions } from "./types";
import { ReintersectDocumentComponentError } from "@reintersect/jsx";
import { Cause, Effect, Exit, Option } from "effect";

class ReintersectAbortError extends Error {
  override readonly name = "AbortError";
}

const abortError = (): Error =>
  typeof DOMException === "function"
    ? new DOMException("The operation was aborted.", "AbortError")
    : new ReintersectAbortError("The operation was aborted.");

function withoutComponentCause<E>(error: E): E;
function withoutComponentCause(error: unknown): unknown {
  return error instanceof ReintersectDocumentComponentError
    ? new ReintersectDocumentComponentError({
        component: error.component,
        message: error.message,
        path: error.path,
        reason: error.reason,
      })
    : error;
}

const exitResult = <A, E>(exit: Exit.Exit<A, E>): ReintersectResult<A, E> => {
  if (Exit.isSuccess(exit)) return { data: exit.value, error: null };
  if (Cause.isInterrupted(exit.cause)) throw abortError();
  if (Cause.defects(exit.cause).length > 0) throw Cause.squash(exit.cause);

  return Option.match(Cause.failureOption(exit.cause), {
    onNone: () => {
      throw Cause.squash(exit.cause);
    },
    onSome: (error) => ({ data: null, error: withoutComponentCause(error) }),
  });
};

export const runPromiseResult = async <R, LayerError, A, E>({
  effect,
  runtime,
  signal,
}: RunPromiseResultOptions<R, LayerError, A, E>): Promise<ReintersectResult<A, E | LayerError>> =>
  exitResult(await runtime.runPromiseExit(effect, { signal }));

export const runEffectResult = async <A, E>({ effect, signal }: RunEffectResultOptions<A, E>) =>
  exitResult(await Effect.runPromiseExit(effect, { signal }));
