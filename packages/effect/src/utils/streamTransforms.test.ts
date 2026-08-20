import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Fiber, Stream, TestClock } from "effect";
import { frameNdjson, ndjsonLines, SSE_HEARTBEAT_INTERVAL, toSSEStream } from "./streamTransforms";

const decoder = new TextDecoder();

const collect = <A>(stream: Stream.Stream<A>) =>
  Stream.runCollect(stream).pipe(Effect.map(Chunk.toReadonlyArray));

describe("ndjsonLines", () => {
  it.effect(
    "splits a backlog that arrives as one concatenated payload",
    Effect.fn(function* () {
      const backlog = [{ type: "start" }, { type: "start-step" }, { type: "text-delta" }]
        .map((chunk) => frameNdjson(JSON.stringify(chunk)))
        .join("");

      const lines = yield* collect(ndjsonLines(Stream.make(backlog)));

      expect(lines.map((line) => JSON.parse(line))).toEqual([
        { type: "start" },
        { type: "start-step" },
        { type: "text-delta" },
      ]);
    }),
  );

  it.effect(
    "yields nothing for the empty backlog a fresh listener receives",
    Effect.fn(function* () {
      const lines = yield* collect(ndjsonLines(Stream.make("")));

      expect(lines).toEqual([]);
    }),
  );

  it.effect(
    "rejoins a line split across payloads",
    Effect.fn(function* () {
      const lines = yield* collect(ndjsonLines(Stream.make('{"type":"te', 'xt-delta"}\n')));

      expect(lines.map((line) => JSON.parse(line))).toEqual([{ type: "text-delta" }]);
    }),
  );
});

describe("toSSEStream", () => {
  it.effect(
    "emits each chunk as its own data frame",
    Effect.fn(function* () {
      const frames = yield* collect(toSSEStream(Stream.make({ type: "start" }, { type: "end" })));

      expect(frames.map((frame) => decoder.decode(frame))).toEqual([
        'data: {"type":"start"}\n\n',
        'data: {"type":"end"}\n\n',
      ]);
    }),
  );

  it.effect(
    "keeps the connection warm while the source is silent",
    Effect.fn(function* () {
      const silence = Stream.fromEffect(
        Effect.sleep(SSE_HEARTBEAT_INTERVAL).pipe(Effect.as({ type: "finish" })),
      );

      const fiber = yield* Effect.fork(collect(toSSEStream(silence)));

      yield* TestClock.adjust(SSE_HEARTBEAT_INTERVAL);

      const frames = yield* Fiber.join(fiber);
      const decoded = frames.map((frame) => decoder.decode(frame));

      expect(decoded).toContain(":\n\n");
      expect(decoded).toContain('data: {"type":"finish"}\n\n');
    }),
  );
});
