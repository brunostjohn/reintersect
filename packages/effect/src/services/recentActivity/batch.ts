import { Chunk, Deferred, type Duration, Effect, Fiber, Queue, Stream } from "effect";

export interface BatchedWriterOptions<A> {
  readonly capacity: number;
  readonly flushSize: number;
  readonly flushWindow: Duration.Duration;
  readonly shutdownGrace: Duration.Duration;
  readonly flush: (items: Chunk.Chunk<A>) => Effect.Effect<void>;
}

export const makeBatchedWriter = Effect.fn("batchedWriter.make")(function* <A>({
  capacity,
  flushSize,
  flushWindow,
  shutdownGrace,
  flush,
}: BatchedWriterOptions<A>) {
  const queue = yield* Queue.sliding<A>(capacity);
  const stop = yield* Deferred.make<void>();

  const guardedFlush = (items: Chunk.Chunk<A>) =>
    flush(items).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Batched writer flush failed", { cause, count: Chunk.size(items) }),
      ),
    );

  const drain = yield* Stream.fromQueue(queue).pipe(
    Stream.interruptWhenDeferred(stop),
    Stream.groupedWithin(flushSize, flushWindow),
    Stream.filter(Chunk.isNonEmpty),
    Stream.runForEach(guardedFlush),
    Effect.catchAllCause((cause) => Effect.logError("Batched writer drain stopped", { cause })),
    Effect.forkScoped,
  );

  yield* Effect.addFinalizer(() =>
    Effect.gen(function* () {
      yield* Deferred.succeed(stop, undefined);
      yield* Fiber.join(drain).pipe(Effect.timeout(shutdownGrace), Effect.ignore);

      const remaining = yield* Queue.takeAll(queue);

      yield* guardedFlush(remaining).pipe(
        Effect.timeout(shutdownGrace),
        Effect.ignore,
        Effect.when(() => Chunk.isNonEmpty(remaining)),
      );
    }),
  );

  return {
    offer: (item: A) => Queue.offer(queue, item).pipe(Effect.asVoid),
  } as const;
});
