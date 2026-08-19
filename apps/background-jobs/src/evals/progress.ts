import { Clock, Console, Effect, Ref } from "effect";

export interface EvalProgress {
  readonly step: (label: string) => Effect.Effect<void>;
  readonly note: (message: string) => Effect.Effect<void>;
}

const timestamp = (elapsedMs: number) => {
  const seconds = Math.round(elapsedMs / 1000);

  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

export const makeEvalProgress = Effect.fn("evals.progress")(function* (
  scope: string,
  total: number,
) {
  const completed = yield* Ref.make(0);
  const startedAt = yield* Clock.currentTimeMillis;

  return {
    step: (label: string) =>
      Effect.gen(function* () {
        const done = yield* Ref.updateAndGet(completed, (count) => count + 1);
        const now = yield* Clock.currentTimeMillis;

        yield* Console.error(`[${timestamp(now - startedAt)}] ${scope} ${done}/${total} ${label}`);
      }),
    note: (message: string) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;

        yield* Console.error(`[${timestamp(now - startedAt)}] ${scope} ${message}`);
      }),
  } satisfies EvalProgress;
});
