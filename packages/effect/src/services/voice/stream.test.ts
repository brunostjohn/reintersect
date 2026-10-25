import type { VoiceServiceError, VoiceStreamConnection } from "#services/voice/types";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Fiber, Mailbox, Stream, TestClock } from "effect";
import { makeDiarizationStream } from "#services/voice/stream";

const FINISH = JSON.stringify({ type: "finish" });

const READY = {
  type: "ready",
  diarizer: "nemotron-3-diarization@def5678",
  embedder: "wespeaker-resnet34-lm@abc1234",
  latencyMs: 1040,
};

const ACTIVITY = { type: "activity", startMs: 0, frameMs: 80, masks: [0, 1, 1, 3, 2] };

const EMBEDDING = {
  type: "embedding",
  speaker: 1,
  embedding: Array.from({ length: 256 }, (_, index) => (index === 1 ? 1 : 0)),
  cleanSpeechMs: 3200,
  atMs: 9600,
};

interface FakeConnectionOptions {
  readonly answerFinish: boolean;
}

const fakeConnection = ({ answerFinish }: FakeConnectionOptions) =>
  Effect.gen(function* () {
    const frames = yield* Mailbox.make<Uint8Array | string, VoiceServiceError>();
    const sent: Array<Uint8Array | string> = [];

    const connection: VoiceStreamConnection = {
      send: (frame) =>
        Effect.sync(() => {
          sent.push(frame);

          if (answerFinish && frame === FINISH)
            frames.unsafeOffer(JSON.stringify({ type: "done" }));
        }),
      frames: Mailbox.toStream(frames),
    };

    return {
      connection,
      sent,
      emit: (message: unknown) => frames.offer(JSON.stringify(message)),
      emitRaw: (frame: Uint8Array | string) => frames.offer(frame),
      close: frames.end,
    };
  });

describe("makeDiarizationStream", () => {
  it.scoped("forwards events in order and finishes once the service is done", () =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: true });
      const stream = yield* makeDiarizationStream(fake.connection);

      yield* fake.emit(READY);
      yield* fake.emit(ACTIVITY);
      yield* fake.emit(EMBEDDING);
      yield* stream.send(new Uint8Array([1, 2, 3, 4]));
      yield* stream.finish;

      const events = yield* Stream.runCollect(stream.events);

      expect(Chunk.toReadonlyArray(events)).toStrictEqual([
        { ...READY, embedder: { model: "wespeaker-resnet34-lm", modelVersion: "abc1234" } },
        ACTIVITY,
        EMBEDDING,
      ]);
      expect(fake.sent).toStrictEqual([new Uint8Array([1, 2, 3, 4]), FINISH]);
    }),
  );

  it.scoped("sends the finish frame once however often finish runs", () =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: true });
      const stream = yield* makeDiarizationStream(fake.connection);

      yield* stream.finish;
      yield* stream.finish;

      expect(fake.sent).toStrictEqual([FINISH]);
    }),
  );

  it.scoped("fails the events and finish with the reason of a service error", () =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: true });
      const stream = yield* makeDiarizationStream(fake.connection);

      yield* fake.emit(READY);
      yield* fake.emit({ type: "error", reason: "Overloaded", message: "Too many streams" });

      const eventsError = yield* Stream.runDrain(stream.events).pipe(Effect.flip);
      const finishError = yield* stream.finish.pipe(Effect.flip);

      expect(eventsError).toMatchObject({
        _tag: "VoiceServiceError",
        reason: "Overloaded",
        message: "Too many streams",
      });
      expect(finishError.reason).toBe("Overloaded");
      expect(fake.sent).toStrictEqual([]);
    }),
  );

  it.scoped("fails as Idle when the service closes a stream that stopped sending audio", () =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: false });
      const stream = yield* makeDiarizationStream(fake.connection);

      yield* fake.emit(READY);
      yield* fake.emit({ type: "error", reason: "Idle", message: "No audio arrived for 900 s" });
      yield* fake.close;

      const error = yield* Stream.runDrain(stream.events).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "VoiceServiceError", reason: "Idle" });
    }),
  );

  it.scoped("fails as Unavailable when the socket closes before the service is done", () =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: false });
      const stream = yield* makeDiarizationStream(fake.connection);

      yield* fake.emit(ACTIVITY);
      yield* fake.close;

      const error = yield* Stream.runDrain(stream.events).pipe(Effect.flip);

      expect(error.reason).toBe("Unavailable");
    }),
  );

  it.scoped.each([
    { frame: "not json" },
    { frame: JSON.stringify({ type: "activity", startMs: 0, frameMs: 80, masks: [256] }) },
    {
      frame: JSON.stringify({
        type: "embedding",
        speaker: 8,
        embedding: [],
        cleanSpeechMs: 0,
        atMs: 0,
      }),
    },
    { frame: new Uint8Array([123, 125]) },
  ])("fails as Internal on a frame outside the protocol", ({ frame }) =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: false });
      const stream = yield* makeDiarizationStream(fake.connection);

      yield* fake.emitRaw(frame);

      const error = yield* Stream.runDrain(stream.events).pipe(Effect.flip);

      expect(error.reason).toBe("Internal");
    }),
  );

  it.scoped("fails finish as Unavailable when the service never says done", () =>
    Effect.gen(function* () {
      const fake = yield* fakeConnection({ answerFinish: false });
      const stream = yield* makeDiarizationStream(fake.connection);

      const fiber = yield* Effect.fork(Effect.flip(stream.finish));
      yield* TestClock.adjust("15 seconds");
      const error = yield* Fiber.join(fiber);

      expect(error.reason).toBe("Unavailable");
      expect(fake.sent).toStrictEqual([FINISH]);
    }),
  );
});
