import type { WaitUntil } from "#app/specTypes";
import type { EffectWaitUntil } from "./types";
import { type Cause, Effect, FiberSet, Runtime } from "effect";

const logFailure = (cause: Cause.Cause<unknown>) =>
  Effect.logError("A waitUntil task failed", cause);

export const effectWaitUntil =
  (waitUntil: WaitUntil): EffectWaitUntil =>
  <E, R>(task: Effect.Effect<unknown, E, R>) =>
    Effect.flatMap(Effect.runtime<R>(), (runtime) =>
      Effect.sync(() =>
        waitUntil(Runtime.runPromise(runtime)(Effect.catchAllCause(task, logFailure))),
      ),
    );

export const scopedWaitUntil = Effect.map(
  FiberSet.makeRuntime<never>(),
  (run): WaitUntil =>
    (task) => {
      run(Effect.tryPromise(async () => await task).pipe(Effect.catchAllCause(logFailure)));
    },
);
