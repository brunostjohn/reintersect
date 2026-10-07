import type { InferUIMessageChunk, UIMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Either, Layer, Logger, LogLevel, Option, Stream } from "effect";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "#errors/index";
import { RedisTestLayer } from "#testFixtures/redis";
import { ResumableStreams } from "./resumableStreams";

const ResumableStreamsTestLayer = ResumableStreams.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(RedisTestLayer),
);

const SOURCE_FAILURE = new AiGenerationError({
  cause: new AiMessageStreamOpaqueCause({
    message: "Error reading AI message stream: the consumer threw",
    originalError: Option.none(),
  }),
});

const errorLogger = () => {
  const errors: unknown[] = [];
  const layer = Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      if (LogLevel.greaterThanEqual(logLevel, LogLevel.Error)) errors.push(message);
    }),
  );

  return { errors, layer };
};

describe("ResumableStreams.forAI", () => {
  it.live("fails the reader with the source's own error and still finishes the stream", () => {
    const logger = errorLogger();

    return Effect.gen(function* () {
      const streams = yield* ResumableStreams;

      const streamId = "resumable-source-failure";
      const resumable = yield* streams
        .forAI<UIMessage>()
        .create(
          Stream.concat(
            Stream.make({ type: "start", messageId: "reply-1" } as const),
            Stream.fail(SOURCE_FAILURE),
          ),
          streamId,
        );
      const read = yield* Stream.runCollect(Stream.either(resumable));

      expect(Chunk.toReadonlyArray(read)).toStrictEqual([
        Either.right({ type: "start", messageId: "reply-1" }),
        Either.left(SOURCE_FAILURE),
      ]);
      expect(yield* streams.exists(streamId)).toStrictEqual(Option.some("finished"));
      expect(logger.errors).toContainEqual([
        "A resumable stream's source failed, so the stream was closed early",
        expect.objectContaining({
          streamId,
          error: expect.stringContaining("the consumer threw"),
        }),
      ]);
    }).pipe(Effect.provide(Layer.merge(ResumableStreamsTestLayer, logger.layer)));
  });

  it.live("drops a chunk it cannot serialise and keeps streaming the rest", () => {
    const logger = errorLogger();

    return Effect.gen(function* () {
      const streams = yield* ResumableStreams;

      const streamId = "resumable-unserialisable-chunk";
      const chunks: ReadonlyArray<InferUIMessageChunk<UIMessage>> = [
        { type: "start" },
        { type: "data-count", data: { count: BigInt(1) } },
        { type: "finish" },
      ];
      const resumable = yield* streams
        .forAI<UIMessage>()
        .create(Stream.fromIterable(chunks), streamId);
      const read = yield* Stream.runCollect(resumable);

      expect(Chunk.toReadonlyArray(read)).toStrictEqual([{ type: "start" }, { type: "finish" }]);
      expect(logger.errors).toContainEqual([
        "Dropping a resumable stream chunk that could not be serialised",
        expect.objectContaining({ streamId, error: expect.stringContaining("BigInt") }),
      ]);
    }).pipe(Effect.provide(Layer.merge(ResumableStreamsTestLayer, logger.layer)));
  });
});
