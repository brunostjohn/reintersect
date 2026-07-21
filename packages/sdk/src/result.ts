import type { ReintersectResult, RunPromiseResultOptions } from "./types";
import { Cause, Exit, Option } from "effect";

class ReintersectAbortError extends Error {
  override readonly name = "AbortError";
}

const abortError = (): Error =>
  typeof DOMException === "function"
    ? new DOMException("The operation was aborted.", "AbortError")
    : new ReintersectAbortError("The operation was aborted.");

export const runPromiseResult = async <R, LayerError, A, E>({
  effect,
  runtime,
  signal,
}: RunPromiseResultOptions<R, LayerError, A, E>): Promise<ReintersectResult<A, E | LayerError>> => {
  const exit = await runtime.runPromiseExit(effect, { signal });
  if (Exit.isSuccess(exit)) return { data: exit.value, error: null };
  if (Cause.isInterrupted(exit.cause)) throw abortError();
  if (Cause.defects(exit.cause).length > 0) throw Cause.squash(exit.cause);

  return Option.match(Cause.failureOption(exit.cause), {
    onNone: () => {
      throw Cause.squash(exit.cause);
    },
    onSome: (error) => ({ data: null, error }),
  });
};
