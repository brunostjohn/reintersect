import type { SegmentFrame } from "./segmentStream.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Cause, Clock, Duration, Effect, Exit, Fiber, Option, Ref, TestClock } from "effect";
import { StoryAgentWriteRejectedError } from "./errors.ts";
import {
  paceSegment,
  STORY_AGENT_TYPING_CHARS_PER_SECOND,
  STORY_AGENT_TYPING_MAX_LAG,
  STORY_SEGMENT_FRAME_SPACING,
} from "./segmentPace.ts";

const LAUNCH = "The launch moved to Friday.";

const SENTENCE = "The launch moved to Friday because the venue needed one more week.";

const BURST = "We ship Friday. ".repeat(40);

const SPACING_MILLIS = Duration.toMillis(STORY_SEGMENT_FRAME_SPACING);

const LAG_MILLIS = Duration.toMillis(STORY_AGENT_TYPING_MAX_LAG);

const FRAME_CHARS = Math.round((STORY_AGENT_TYPING_CHARS_PER_SECOND * SPACING_MILLIS) / 1000);

const CHUNK_CHARS = 64;

const CHUNK_MILLIS = 200;

const REFUSED = new StoryAgentWriteRejectedError({ storyId: "story1", reason: "streamClosed" });

interface TimedFrame extends SegmentFrame {
  readonly at: number;
}

const makeRecorder = Effect.gen(function* () {
  const frames = yield* Ref.make<ReadonlyArray<TimedFrame>>([]);
  const framed = yield* Ref.make(false);

  const frame = (next: SegmentFrame) =>
    Effect.flatMap(Clock.currentTimeMillis, (at) =>
      Ref.update(frames, Array.append({ ...next, at })),
    );

  return { frames, framed, frame };
});

const timeline = (frames: ReadonlyArray<TimedFrame>) =>
  Array.map(frames, ({ at, text }) => [at, text] as const);

describe("paceSegment", () => {
  it.effect("types a landed sentence a few characters a frame at the typing rate", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;

      const fiber = yield* Effect.fork(
        paceSegment({ frame, framed, draft: (show) => Effect.as(show(SENTENCE), "drafted") }),
      );

      yield* TestClock.adjust(Duration.seconds(5));

      const paced = yield* Fiber.join(fiber);
      const typed = yield* Ref.get(frames);

      const count = Math.ceil(SENTENCE.length / FRAME_CHARS);

      expect(timeline(typed)).toStrictEqual(
        Array.makeBy(count, (index) => [
          index * SPACING_MILLIS,
          SENTENCE.slice(0, (index + 1) * FRAME_CHARS),
        ]),
      );
      expect(Array.map(typed, ({ seq }) => seq)).toStrictEqual(Array.range(1, count));
      expect(paced).toStrictEqual({
        drafted: "drafted",
        shown: SENTENCE,
        seq: count,
        firstFrameAt: Option.some(0),
      });
      expect(yield* Ref.get(framed)).toBe(true);
    }),
  );

  it.effect("never types past what the model has written and sends nothing while it waits", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;

      const fiber = yield* Effect.fork(
        paceSegment({
          frame,
          framed,
          draft: (show) =>
            Effect.gen(function* () {
              yield* show("The launch ");
              yield* Effect.sleep(Duration.seconds(2));
              yield* show(LAUNCH);
            }),
        }),
      );

      yield* TestClock.adjust(Duration.seconds(5));

      const paced = yield* Fiber.join(fiber);

      expect(timeline(yield* Ref.get(frames))).toStrictEqual([
        [0, "The l"],
        [100, "The launch"],
        [200, "The launch "],
        [2000, "The launch moved"],
        [2100, "The launch moved to F"],
        [2200, "The launch moved to Friday"],
        [2300, LAUNCH],
      ]);
      expect(paced).toMatchObject({ shown: LAUNCH, seq: 7 });
    }),
  );

  it.effect("widens each frame so a burst from the model lands within the lag", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;

      const fiber = yield* Effect.fork(
        paceSegment({ frame, framed, draft: (show) => show(BURST) }),
      );

      yield* TestClock.adjust(Duration.seconds(10));
      yield* Fiber.join(fiber);

      const typed = yield* Ref.get(frames);
      const widened = Math.ceil((BURST.length * SPACING_MILLIS) / LAG_MILLIS);
      const count = BURST.length / widened;

      expect(widened).toBeGreaterThan(FRAME_CHARS);
      expect(timeline(typed)).toStrictEqual(
        Array.makeBy(count, (index) => [
          index * SPACING_MILLIS,
          BURST.slice(0, (index + 1) * widened),
        ]),
      );
      expect(Math.max(...Array.map(typed, ({ at }) => at))).toBeLessThanOrEqual(LAG_MILLIS);
    }),
  );

  it.effect("keeps every character within the lag of a fast model and frames apart", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;

      const chunks = BURST.length / CHUNK_CHARS;
      const fiber = yield* Effect.fork(
        paceSegment({
          frame,
          framed,
          draft: (show) =>
            Effect.forEach(
              Array.range(1, chunks),
              (index) =>
                Effect.zipRight(
                  Effect.sleep(Duration.millis(CHUNK_MILLIS)),
                  show(BURST.slice(0, index * CHUNK_CHARS)),
                ),
              { discard: true },
            ),
        }),
      );

      yield* TestClock.adjust(Duration.seconds(20));

      const paced = yield* Fiber.join(fiber);
      const typed = yield* Ref.get(frames);

      const lateness = Array.map(Array.range(1, chunks), (index) =>
        Option.match(
          Array.findFirst(typed, ({ text }) => text.length >= index * CHUNK_CHARS),
          {
            onNone: () => Number.POSITIVE_INFINITY,
            onSome: ({ at }) => at - index * CHUNK_MILLIS,
          },
        ),
      );
      const gaps = Array.zipWith(
        Array.drop(typed, 1),
        typed,
        (next, previous) => next.at - previous.at,
      );

      expect(paced.shown).toBe(BURST);
      expect(Math.max(...lateness)).toBeLessThanOrEqual(LAG_MILLIS);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(SPACING_MILLIS);
      expect(Array.filter(typed, ({ text }) => !BURST.startsWith(text))).toStrictEqual([]);
    }),
  );

  it.effect("cuts back to what the draft still says when it drops text", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;

      const fiber = yield* Effect.fork(
        paceSegment({
          frame,
          framed,
          draft: (show) =>
            Effect.gen(function* () {
              yield* show(LAUNCH);
              yield* Effect.sleep(Duration.seconds(1));
              yield* show("The launch moved.");
            }),
        }),
      );

      yield* TestClock.adjust(Duration.seconds(5));

      const paced = yield* Fiber.join(fiber);

      expect(timeline(yield* Ref.get(frames))).toStrictEqual([
        [0, "The l"],
        [100, "The launch"],
        [200, "The launch move"],
        [300, "The launch moved to "],
        [400, "The launch moved to Frida"],
        [500, LAUNCH],
        [1000, "The launch moved."],
      ]);
      expect(paced.shown).toBe("The launch moved.");
    }),
  );

  it.effect("stops typing and the model stream at the frame the story refuses", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;
      const writes = yield* Ref.make(0);
      const draftStopped = yield* Ref.make(false);

      const refusing = (next: SegmentFrame) =>
        Effect.flatMap(
          Ref.updateAndGet(writes, (count) => count + 1),
          (count) => (count === 3 ? Effect.fail(REFUSED) : frame(next)),
        );
      const fiber = yield* Effect.fork(
        paceSegment({
          frame: refusing,
          framed,
          draft: (show) =>
            Effect.zipRight(show(SENTENCE), Effect.never).pipe(
              Effect.onInterrupt(() => Ref.set(draftStopped, true)),
            ),
        }),
      );

      yield* TestClock.adjust(Duration.millis(2 * SPACING_MILLIS));

      const exit = yield* Fiber.poll(fiber);

      yield* TestClock.adjust(Duration.seconds(5));

      expect(
        Option.flatMap(exit, (done) => Option.flatMap(Exit.causeOption(done), Cause.failureOption)),
      ).toStrictEqual(Option.some(REFUSED));
      expect(timeline(yield* Ref.get(frames))).toStrictEqual([
        [0, "The l"],
        [100, "The launch"],
      ]);
      expect(yield* Ref.get(writes)).toBe(3);
      expect(yield* Ref.get(draftStopped)).toBe(true);
    }),
  );

  it.effect("writes nothing more once its run is interrupted mid-sentence", () =>
    Effect.gen(function* () {
      const { frames, framed, frame } = yield* makeRecorder;

      const fiber = yield* Effect.fork(
        paceSegment({ frame, framed, draft: (show) => show(SENTENCE) }),
      );

      yield* TestClock.adjust(Duration.millis(2 * SPACING_MILLIS));

      const exit = yield* Fiber.interrupt(fiber);

      yield* TestClock.adjust(Duration.seconds(5));

      expect(Exit.isInterrupted(exit)).toBe(true);
      expect(timeline(yield* Ref.get(frames))).toStrictEqual([
        [0, "The l"],
        [100, "The launch"],
        [200, "The launch move"],
      ]);
    }),
  );
});
