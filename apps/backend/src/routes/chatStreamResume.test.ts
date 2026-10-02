import type { UIMessageChunk } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Option, Stream } from "effect";
import { filterResumeStream } from "#routes/chatStreamResume";

const TARGET = "message-target";
const SEGMENT_A = "message-segment-a";

const START_STEP: UIMessageChunk = { type: "start-step" };
const FINISH_STEP: UIMessageChunk = { type: "finish-step" };
const FINISH: UIMessageChunk = { type: "finish" };

const start = (messageId: string): UIMessageChunk => ({ type: "start", messageId });

const cursor = (messageId: string, step: number): UIMessageChunk => ({
  type: "data-streamCursor",
  transient: true,
  data: { messageId, step, partIndex: step * 3 },
});

const metadata = (finishedAt: number): UIMessageChunk => ({
  type: "message-metadata",
  messageMetadata: { timing: { startedAt: 0, finishedAt, steps: [] } },
});

const stepChunks = (messageId: string, step: number): ReadonlyArray<UIMessageChunk> => [
  cursor(messageId, step),
  START_STEP,
  { type: "text-start", id: `${messageId}-${step}` },
  { type: "text-delta", id: `${messageId}-${step}`, delta: `step ${step}` },
  { type: "text-end", id: `${messageId}-${step}` },
  FINISH_STEP,
];

interface CollectOptions {
  readonly chunks: ReadonlyArray<UIMessageChunk>;
  readonly resume: Option.Option<{ readonly messageId: string; readonly step: number }>;
  readonly sealed?: ReadonlyArray<string>;
}

const collect = ({ chunks, resume, sealed = [] }: CollectOptions) =>
  Stream.runCollect(
    filterResumeStream({
      chunks: Stream.fromIterable(chunks),
      resume,
      isSealed: (messageId) => Effect.succeed(sealed.includes(messageId)),
    }),
  ).pipe(Effect.map(Chunk.toReadonlyArray));

describe("filterResumeStream", () => {
  it.effect(
    "passes every chunk through when no resume point is given",
    Effect.fn(function* () {
      const chunks = [
        start(SEGMENT_A),
        ...stepChunks(SEGMENT_A, 0),
        FINISH,
        start(TARGET),
        metadata(1),
        ...stepChunks(TARGET, 0),
        FINISH,
      ];

      const forwarded = yield* collect({ chunks, resume: Option.none(), sealed: [SEGMENT_A] });

      expect(forwarded).toEqual(chunks);
    }),
  );

  it.effect(
    "skips the steps below the resume point and forwards the rest",
    Effect.fn(function* () {
      const forwarded = yield* collect({
        chunks: [
          start(TARGET),
          ...stepChunks(TARGET, 0),
          ...stepChunks(TARGET, 1),
          ...stepChunks(TARGET, 2),
          ...stepChunks(TARGET, 3),
          FINISH,
        ],
        resume: Option.some({ messageId: TARGET, step: 2 }),
      });

      expect(forwarded).toEqual([
        start(TARGET),
        ...stepChunks(TARGET, 2),
        ...stepChunks(TARGET, 3),
        FINISH,
      ]);
    }),
  );

  it.effect(
    "emits only the latest held metadata, once, before the first forwarded chunk",
    Effect.fn(function* () {
      const forwarded = yield* collect({
        chunks: [
          start(TARGET),
          metadata(1),
          ...stepChunks(TARGET, 0),
          metadata(2),
          ...stepChunks(TARGET, 1),
          metadata(3),
          ...stepChunks(TARGET, 2),
          metadata(4),
          FINISH,
        ],
        resume: Option.some({ messageId: TARGET, step: 2 }),
      });

      expect(forwarded).toEqual([
        start(TARGET),
        metadata(3),
        ...stepChunks(TARGET, 2),
        metadata(4),
        FINISH,
      ]);
    }),
  );

  it.effect(
    "drops a sealed earlier segment entirely, including its finish",
    Effect.fn(function* () {
      const forwarded = yield* collect({
        chunks: [
          start(SEGMENT_A),
          metadata(1),
          ...stepChunks(SEGMENT_A, 0),
          { type: "finish", messageMetadata: { timing: { startedAt: 0, steps: [] } } },
          start(TARGET),
          ...stepChunks(TARGET, 1),
          ...stepChunks(TARGET, 2),
          FINISH,
        ],
        resume: Option.some({ messageId: TARGET, step: 2 }),
        sealed: [SEGMENT_A],
      });

      expect(forwarded).toEqual([start(TARGET), ...stepChunks(TARGET, 2), FINISH]);
    }),
  );

  it.effect(
    "forwards another message that is not sealed yet",
    Effect.fn(function* () {
      const segment = [start(SEGMENT_A), metadata(1), ...stepChunks(SEGMENT_A, 0), FINISH];

      const forwarded = yield* collect({
        chunks: [...segment, start(TARGET), ...stepChunks(TARGET, 0), ...stepChunks(TARGET, 1)],
        resume: Option.some({ messageId: TARGET, step: 1 }),
      });

      expect(forwarded).toEqual([...segment, start(TARGET), ...stepChunks(TARGET, 1)]);
    }),
  );

  it.effect(
    "forwards finish, error and abort for the resumed message while skipping",
    Effect.fn(function* () {
      const error: UIMessageChunk = { type: "error", errorText: "Provider unavailable" };
      const abort: UIMessageChunk = { type: "abort", reason: "stopped" };

      const forwarded = yield* collect({
        chunks: [
          start(TARGET),
          ...stepChunks(TARGET, 0),
          cursor(TARGET, 1),
          START_STEP,
          error,
          abort,
          FINISH,
        ],
        resume: Option.some({ messageId: TARGET, step: 2 }),
      });

      expect(forwarded).toEqual([start(TARGET), error, abort, FINISH]);
    }),
  );

  it.effect(
    "forwards a continuation whose first cursor already reaches the resume point",
    Effect.fn(function* () {
      const chunks = [
        start(TARGET),
        ...stepChunks(TARGET, 3),
        metadata(1),
        ...stepChunks(TARGET, 4),
        FINISH,
      ];

      const forwarded = yield* collect({
        chunks,
        resume: Option.some({ messageId: TARGET, step: 2 }),
      });

      expect(forwarded).toEqual(chunks);
    }),
  );
});
