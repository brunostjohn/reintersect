import type { InferUIMessageChunk, UIMessage, UIMessageStreamWriter } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Array, Chunk, Deferred, Effect, Ref, Stream } from "effect";
import { createUIMessageStream } from "./createUIMessageStream";

const writeAll = (
  writer: UIMessageStreamWriter<UIMessage>,
  chunks: ReadonlyArray<InferUIMessageChunk<UIMessage>>,
) => Effect.sync(() => Array.forEach(chunks, (chunk) => writer.write(chunk)));

describe("createUIMessageStream", () => {
  it.scopedLive("interrupts the producer once the stream consumer fails", () =>
    Effect.gen(function* () {
      const runtime = yield* Effect.runtime<never>();
      const stopped = yield* Deferred.make<void>();

      const stream = yield* createUIMessageStream<UIMessage, never>({
        execute: (writer) =>
          writeAll(writer, [
            { type: "start", messageId: "reply-1" },
            { type: "text-delta", id: "missing", delta: "orphaned" },
          ]).pipe(
            Effect.zipRight(Effect.never),
            Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
          ),
        onEnd: () => Effect.void,
        runtime,
      });
      const failure = yield* Stream.runDrain(stream).pipe(Effect.flip);

      expect(failure.cause).toMatchObject({
        _tag: "AiMessageStreamOpaqueCause",
        message: expect.stringContaining('text-delta for missing text part with ID "missing"'),
      });
      expect(yield* Deferred.isDone(stopped)).toBe(true);
    }),
  );

  it.scopedLive("ends with a producer that finishes and never interrupts it", () =>
    Effect.gen(function* () {
      const runtime = yield* Effect.runtime<never>();
      const interrupted = yield* Ref.make(false);

      const stream = yield* createUIMessageStream<UIMessage, never>({
        execute: (writer) =>
          writeAll(writer, [
            { type: "start", messageId: "reply-1" },
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "hello" },
            { type: "text-end", id: "t1" },
            { type: "finish" },
          ]).pipe(Effect.onInterrupt(() => Ref.set(interrupted, true))),
        onEnd: () => Effect.void,
        runtime,
      });
      const chunks = yield* Stream.runCollect(stream);

      expect(Array.map(Chunk.toReadonlyArray(chunks), ({ type }) => type)).toStrictEqual([
        "start",
        "text-start",
        "text-delta",
        "text-end",
        "finish",
      ]);
      expect(yield* Ref.get(interrupted)).toBe(false);
    }),
  );

  it.live("stops a producer whose stream never runs once the owning scope closes", () =>
    Effect.gen(function* () {
      const runtime = yield* Effect.runtime<never>();
      const started = yield* Deferred.make<void>();
      const stopped = yield* Deferred.make<void>();

      yield* createUIMessageStream<UIMessage, never>({
        execute: () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.zipRight(Effect.never),
            Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
          ),
        runtime,
      }).pipe(Effect.zipRight(Deferred.await(started)), Effect.scoped);

      expect(yield* Deferred.isDone(stopped)).toBe(true);
    }),
  );
});
