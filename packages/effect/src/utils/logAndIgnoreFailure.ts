import type { Cause } from "effect";
import { Effect } from "effect";

export interface LogAndIgnoreFailureOptions<E, R> {
  label: string;
  context?: Record<string, unknown>;
  onFailure?: (cause: Cause.Cause<E>) => Effect.Effect<void, never, R>;
}

export const logAndIgnoreFailure =
  <E, R2 = never>({ label, context = {}, onFailure }: LogAndIgnoreFailureOptions<E, R2>) =>
  <A, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<void, never, R | R2> =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.gen(function* () {
          yield* Effect.logWarning(label, { cause, ...context });
          if (onFailure) yield* onFailure(cause);
        }),
      ),
      Effect.asVoid,
    );

export const runAndIgnoreFailure = <A, E, R, R2 = never>(
  effect: Effect.Effect<A, E, R>,
  options: LogAndIgnoreFailureOptions<E, R2>,
  runPromise: (effect: Effect.Effect<void, never, R | R2>) => Promise<void>,
): Promise<void> => runPromise(effect.pipe(logAndIgnoreFailure(options)));
