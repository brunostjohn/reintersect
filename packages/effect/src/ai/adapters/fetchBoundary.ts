import { Cause, type Effect, Exit, Runtime } from "effect";

export const runAtFetchBoundary =
  <R>(runtime: Runtime.Runtime<R>) =>
  async <A, E>(effect: Effect.Effect<A, E, R>) =>
    Exit.match(await Runtime.runPromiseExit(runtime)(effect), {
      onFailure: (cause) => {
        throw Cause.squash(cause);
      },
      onSuccess: (value) => value,
    });
