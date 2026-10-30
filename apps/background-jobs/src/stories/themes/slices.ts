import { Array, Clock, Duration, Effect, Ref } from "effect";

const SLICE_MS = 20;

const SLICE_ITEMS = 8;

export interface FoldPausedOptions<A, S> {
  readonly initial: S;
  readonly step: (state: S, item: A, index: number) => S;
  readonly pause: Effect.Effect<void>;
}

export interface FlatMapPausedOptions<A, B> {
  readonly expand: (item: A, index: number) => ReadonlyArray<B>;
  readonly pause: Effect.Effect<void>;
}

const indexedChunks = <A>(items: ReadonlyArray<A>) =>
  Array.chunksOf(
    Array.map(items, (item, index) => [item, index] as const),
    SLICE_ITEMS,
  );

export const foldPaused = <A, S>(
  items: ReadonlyArray<A>,
  { initial, step, pause }: FoldPausedOptions<A, S>,
) =>
  Effect.reduce(indexedChunks(items), initial, (state, chunk) =>
    Effect.zipRight(
      pause,
      Effect.sync(() =>
        Array.reduce(chunk, state, (current, [item, index]) => step(current, item, index)),
      ),
    ),
  );

export const flatMapPaused = <A, B>(
  items: ReadonlyArray<A>,
  { expand, pause }: FlatMapPausedOptions<A, B>,
) =>
  Effect.map(
    Effect.forEach(indexedChunks(items), (chunk) =>
      Effect.zipRight(
        pause,
        Effect.sync(() => Array.flatMap(chunk, ([item, index]) => expand(item, index))),
      ),
    ),
    Array.flatten,
  );

export const makeSlicedPause = Effect.gen(function* () {
  const lastPauseAt = yield* Ref.make(yield* Clock.currentTimeMillis);

  return Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const last = yield* Ref.get(lastPauseAt);

    if (now - last < SLICE_MS) return;

    yield* Effect.sleep(Duration.zero);
    yield* Ref.set(lastPauseAt, yield* Clock.currentTimeMillis);
  });
});
