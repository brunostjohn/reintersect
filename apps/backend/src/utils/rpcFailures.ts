import { Array, Effect, Predicate } from "effect";

interface LogRpcFailureOptions {
  readonly scope: string;
  readonly infrastructureTags: ReadonlyArray<string>;
}

export const logRpcFailure =
  ({ scope, infrastructureTags }: LogRpcFailureOptions) =>
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapError((error) =>
        Effect.if(
          Array.some(infrastructureTags, (tag) => Predicate.isTagged(error, tag)),
          {
            onTrue: () => Effect.logError(`Failed to handle ${scope}.${operation}`, { error }),
            onFalse: () => Effect.logInfo(`Rejected ${scope}.${operation}`, { error }),
          },
        ),
      ),
      Effect.tapDefect((cause) =>
        Effect.logError(`Failed to handle ${scope}.${operation}`, { cause }),
      ),
    );
