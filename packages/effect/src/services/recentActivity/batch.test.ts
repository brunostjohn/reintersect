import { describe, expect, it } from "@effect/vitest";
import { Chunk, Context, Duration, Effect, Exit, Layer, Queue, Scope, TestClock } from "effect";
import { makeBatchedWriter } from "./batch";

const OPTIONS = {
  capacity: 100,
  flushSize: 3,
  flushWindow: Duration.seconds(1),
  shutdownGrace: Duration.seconds(1),
};

const makeCapture = Effect.gen(function* () {
  const flushes = yield* Queue.unbounded<ReadonlyArray<number>>();
  const flush = (items: Chunk.Chunk<number>) =>
    Queue.offer(flushes, Chunk.toReadonlyArray(items)).pipe(Effect.asVoid);

  return { flushes, flush };
});

const settle = Effect.repeatN(Effect.yieldNow(), 20);

describe("makeBatchedWriter", () => {
  it.effect("flushes a partial batch once the window elapses", () =>
    Effect.gen(function* () {
      const { flushes, flush } = yield* makeCapture;
      const writer = yield* makeBatchedWriter({ ...OPTIONS, flush });

      yield* writer.offer(1);
      yield* writer.offer(2);
      yield* settle;

      expect(yield* Queue.size(flushes)).toBe(0);

      yield* TestClock.adjust(OPTIONS.flushWindow);

      expect(yield* Queue.take(flushes)).toStrictEqual([1, 2]);
    }).pipe(Effect.scoped),
  );

  it.effect("flushes as soon as the batch size is reached", () =>
    Effect.gen(function* () {
      const { flushes, flush } = yield* makeCapture;
      const writer = yield* makeBatchedWriter({ ...OPTIONS, flush });

      yield* writer.offer(1);
      yield* writer.offer(2);
      yield* writer.offer(3);

      expect(yield* Queue.take(flushes)).toStrictEqual([1, 2, 3]);
    }).pipe(Effect.scoped),
  );

  it.effect("keeps draining after a flush dies", () =>
    Effect.gen(function* () {
      const { flushes, flush } = yield* makeCapture;
      const writer = yield* makeBatchedWriter({
        ...OPTIONS,
        flush: (items: Chunk.Chunk<number>) =>
          Chunk.contains(items, 1) ? Effect.die(new Error("boom")) : flush(items),
      });

      yield* writer.offer(1);
      yield* writer.offer(2);
      yield* writer.offer(3);
      yield* settle;
      yield* writer.offer(4);
      yield* writer.offer(5);
      yield* writer.offer(6);

      expect(yield* Queue.take(flushes)).toStrictEqual([4, 5, 6]);
    }).pipe(Effect.scoped),
  );

  it.effect("flushes queued items when the scope closes", () =>
    Effect.gen(function* () {
      const { flushes, flush } = yield* makeCapture;
      const scope = yield* Scope.make();
      const writer = yield* makeBatchedWriter({ ...OPTIONS, flush }).pipe(Scope.extend(scope));

      yield* writer.offer(7);
      yield* writer.offer(8);
      yield* settle;

      expect(yield* Queue.size(flushes)).toBe(0);

      yield* Scope.close(scope, Exit.void);

      expect(yield* Queue.takeAll(flushes)).toStrictEqual(Chunk.of([7, 8]));
      yield* writer.offer(9);
    }),
  );

  it.effect("provides the writer through a scoped layer", () =>
    Effect.gen(function* () {
      const { flushes, flush } = yield* makeCapture;

      class Writer extends Context.Tag("Writer")<
        Writer,
        { readonly offer: (item: number) => Effect.Effect<void> }
      >() {}

      const layer = Layer.scoped(Writer, makeBatchedWriter({ ...OPTIONS, flush }));

      yield* Effect.gen(function* () {
        const writer = yield* Writer;

        yield* writer.offer(10);
      }).pipe(Effect.provide(layer));

      expect(yield* Queue.takeAll(flushes)).toStrictEqual(Chunk.of([10]));
    }),
  );
});
