import type {
  LiveTranscriptionConnection,
  LiveTranscriptionResult,
} from "@reintersect/effect/services";
import type { LiveSegmentDraft, TrackSocketState } from "#calls/live/types";
import { Tracer as OtelTracer } from "@effect/opentelemetry";
import { describe, expect, it } from "@effect/vitest";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { LiveTranscription, LiveTranscriptionError } from "@reintersect/effect/services";
import { getSpanDescendants } from "@sentry/node";
import { SentrySpanProcessor } from "@sentry/opentelemetry";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Mailbox,
  Option,
  Queue,
  Stream,
  TestClock,
} from "effect";
import { stampArrival } from "#calls/live/preconnect";
import { runTrackTranscription } from "#calls/live/trackStream";

const ORIGIN_MS = Date.parse("2026-09-24T10:00:00.000Z");
const FRAME_SAMPLES = 160;

const TRACK = {
  trackSid: "TR_bruno_mic",
  participantId: "participant-bruno",
  participantIdentity: "member:bruno",
  name: "Bruno",
};

interface FakeSocket {
  readonly sent: Uint8Array[];
  keepAlives: number;
  finished: boolean;
  readonly results: Mailbox.Mailbox<LiveTranscriptionResult, LiveTranscriptionError>;
}

const closedError = new LiveTranscriptionError({
  provider: "deepgram",
  reason: "Closed",
  retryable: true,
  message: "closed",
});

interface FakeTranscriptionOptions {
  readonly failConnects?: boolean;
  readonly opened?: Deferred.Deferred<void>;
}

const makeFakeTranscription = ({ failConnects = false, opened }: FakeTranscriptionOptions = {}) => {
  const sockets: FakeSocket[] = [];
  const connects = { count: 0 };

  const layer = Layer.succeed(LiveTranscription, {
    connect: () =>
      Effect.gen(function* () {
        connects.count += 1;

        if (failConnects) return yield* closedError;
        if (opened !== undefined) yield* Deferred.await(opened);

        const results = yield* Mailbox.make<LiveTranscriptionResult, LiveTranscriptionError>();
        const socket: FakeSocket = { sent: [], keepAlives: 0, finished: false, results };

        sockets.push(socket);
        yield* Effect.addFinalizer(() => results.end);

        return {
          send: (pcm) => Effect.sync(() => void socket.sent.push(pcm)),
          keepAlive: Effect.sync(() => {
            socket.keepAlives += 1;
          }),
          finish: Effect.sync(() => {
            socket.finished = true;
          }).pipe(Effect.zipRight(results.end), Effect.asVoid),
          results: Mailbox.toStream(results),
        } satisfies LiveTranscriptionConnection;
      }),
  });

  return { sockets, connects, layer };
};

const transcript = (
  overrides: Partial<Extract<LiveTranscriptionResult, { kind: "transcript" }>>,
): LiveTranscriptionResult => ({
  kind: "transcript",
  startSeconds: 0,
  endSeconds: 1,
  text: "Ship it Friday.",
  confidence: 0.9,
  words: [],
  final: false,
  speechFinal: false,
  ...overrides,
});

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const frame = () => new Int16Array(FRAME_SAMPLES);

const startTrack = Effect.gen(function* () {
  const audio = yield* Queue.unbounded<Int16Array>();
  const stop = yield* Deferred.make<void>();

  const drafts: LiveSegmentDraft[] = [];
  const states: TrackSocketState[] = [];

  const fiber = yield* runTrackTranscription({
    track: TRACK,
    audio: stampArrival({ audio: Stream.fromQueue(audio), timelineOriginMs: ORIGIN_MS }),
    stop: Deferred.await(stop),
    keyterms: ["Bruno"],
    timelineOriginMs: ORIGIN_MS,
    onResult: (draft) => Effect.sync(() => void drafts.push(draft)),
    onState: (state) => Effect.sync(() => void states.push(state)),
  }).pipe(Effect.fork);

  yield* settle;

  return { audio, stop, drafts, states, fiber };
});

describe("runTrackTranscription", () => {
  it.effect(
    "exports linked audio and result traces without retaining them under the live call",
    () => {
      const fake = makeFakeTranscription();
      const exporter = new InMemorySpanExporter();
      const provider = new NodeTracerProvider({
        spanProcessors: [new SentrySpanProcessor(), new SimpleSpanProcessor(exporter)],
      });
      const telemetry = OtelTracer.layerWithoutOtelTracer.pipe(
        Layer.provide(Layer.succeed(OtelTracer.OtelTracer, provider.getTracer("call-events-test"))),
      );

      return Effect.gen(function* () {
        const call = yield* OtelTracer.currentOtelSpan;
        const track = yield* startTrack;
        const retainedBefore = getSpanDescendants(call).length;
        const results = yield* Effect.fromNullable(fake.sockets[0]?.results);

        yield* Effect.forEach(
          Array.range(1, 100),
          () =>
            Queue.offerAll(track.audio, Array.makeBy(10, frame)).pipe(
              Effect.zipRight(results.offer(transcript({}))),
              Effect.zipRight(settle),
            ),
          { discard: true },
        );

        const events = exporter
          .getFinishedSpans()
          .filter(
            ({ name }) => name === "calls.live.sendAudio" || name === "calls.live.trackResult",
          );

        expect(fake.sockets[0]?.sent).toHaveLength(100);
        expect(track.drafts).toHaveLength(100);
        expect(events).toHaveLength(200);
        expect(new Set(events.map((span) => span.spanContext().traceId)).size).toBe(200);
        expect(events.every((span) => span.parentSpanContext === undefined)).toBe(true);
        expect(
          events.every((span) => span.links[0]?.context.traceId === call.spanContext().traceId),
        ).toBe(true);
        expect(getSpanDescendants(call)).toHaveLength(retainedBefore);

        yield* Fiber.interrupt(track.fiber);
      }).pipe(
        Effect.withSpan("call.run"),
        Effect.provide([fake.layer, telemetry]),
        Effect.ensuring(Effect.promise(() => provider.shutdown())),
      );
    },
  );

  it.effect("sends audio in 100 ms batches and keeps the socket alive every 5 seconds", () => {
    const fake = makeFakeTranscription();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS);

      const track = yield* startTrack;

      yield* Queue.offerAll(track.audio, Array.makeBy(10, frame));
      yield* settle;

      expect(fake.sockets[0]?.sent.map((pcm) => pcm.byteLength)).toEqual([10 * FRAME_SAMPLES * 2]);

      yield* Queue.offerAll(track.audio, Array.makeBy(3, frame));
      yield* settle;
      yield* TestClock.adjust(Duration.millis(100));
      yield* settle;

      expect(fake.sockets[0]?.sent.map((pcm) => pcm.byteLength)).toEqual([
        10 * FRAME_SAMPLES * 2,
        3 * FRAME_SAMPLES * 2,
      ]);
      expect(fake.sockets[0]?.keepAlives).toBe(0);

      yield* TestClock.adjust(Duration.seconds(5));
      yield* settle;

      expect(fake.sockets[0]?.keepAlives).toBe(1);
      expect(track.states).toEqual(["open"]);

      yield* Fiber.interrupt(track.fiber);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect("places results on the call timeline from the moment audio was sent", () => {
    const fake = makeFakeTranscription();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 10_000);

      const track = yield* startTrack;

      yield* Queue.offerAll(track.audio, Array.makeBy(10, frame));
      yield* settle;

      const results = fake.sockets[0]?.results;

      yield* Effect.fromNullable(results).pipe(
        Effect.flatMap((mailbox) =>
          mailbox.offerAll([
            transcript({ startSeconds: 0.02, endSeconds: 0.05, text: "Ship it" }),
            transcript({ startSeconds: 0.02, endSeconds: 0.08, final: true }),
            transcript({ startSeconds: 0.09, endSeconds: 0.09, text: "   ", final: true }),
          ]),
        ),
      );
      yield* settle;

      const [interim, final] = track.drafts;

      expect(track.drafts).toHaveLength(2);
      expect(interim).toMatchObject({
        final: false,
        text: "Ship it",
        startMs: 10_020,
        endMs: 10_050,
      });
      expect(final).toMatchObject({
        ...TRACK,
        final: true,
        text: "Ship it Friday.",
        startMs: 10_020,
        endMs: 10_080,
        wordCount: 3,
      });
      expect(final?.id).toBe(interim?.id);

      yield* Fiber.interrupt(track.fiber);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect("drops the send checkpoints an empty final has moved past", () => {
    const fake = makeFakeTranscription();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 10_000);

      const track = yield* startTrack;

      yield* Queue.offerAll(track.audio, Array.makeBy(10, frame));
      yield* settle;
      yield* TestClock.adjust(Duration.seconds(10));
      yield* Queue.offerAll(track.audio, Array.makeBy(10, frame));
      yield* settle;

      yield* Effect.fromNullable(fake.sockets[0]?.results).pipe(
        Effect.flatMap((mailbox) =>
          mailbox.offerAll([
            transcript({ startSeconds: 0.1, endSeconds: 0.15, text: "", final: true }),
            transcript({ startSeconds: 0.05, endSeconds: 0.15, final: true }),
          ]),
        ),
      );
      yield* settle;

      expect(track.drafts).toHaveLength(1);
      expect(track.drafts[0]).toMatchObject({ final: true, startMs: 19_950, endMs: 20_050 });

      yield* Fiber.interrupt(track.fiber);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect("holds audio that arrives before the socket opens and sends it first", () =>
    Effect.gen(function* () {
      const opened = yield* Deferred.make<void>();
      const fake = makeFakeTranscription({ opened });

      yield* TestClock.setTime(ORIGIN_MS + 10_000);

      const track = yield* startTrack.pipe(Effect.provide(fake.layer));

      yield* Queue.offerAll(track.audio, Array.makeBy(10, frame));
      yield* settle;
      yield* TestClock.adjust(Duration.seconds(2));
      yield* Queue.offerAll(track.audio, Array.makeBy(10, frame));
      yield* settle;

      expect(fake.sockets).toHaveLength(0);

      yield* Deferred.succeed(opened, undefined);
      yield* settle;
      yield* TestClock.adjust(Duration.millis(100));
      yield* settle;

      const sent = Array.map(fake.sockets[0]?.sent ?? [], (pcm) => pcm.byteLength);

      expect(Array.head(sent)).toEqual(Option.some(10 * FRAME_SAMPLES * 2));
      expect(Array.reduce(sent, 0, (total, bytes) => total + bytes)).toBe(20 * FRAME_SAMPLES * 2);

      yield* Effect.fromNullable(fake.sockets[0]?.results).pipe(
        Effect.flatMap((mailbox) =>
          mailbox.offerAll([
            transcript({ startSeconds: 0.02, endSeconds: 0.05, final: true }),
            transcript({ startSeconds: 0.12, endSeconds: 0.15, final: true }),
          ]),
        ),
      );
      yield* settle;

      const [first, second] = track.drafts;

      expect([first?.startMs, first?.endMs]).toEqual([10_020, 10_050]);
      expect(second?.startMs).toBeGreaterThanOrEqual(12_000);
      expect(second?.startMs).toBeLessThan(12_100);

      yield* Fiber.interrupt(track.fiber);
    }),
  );

  it.effect("reports a drop and reconnects when a steady socket closes", () => {
    const fake = makeFakeTranscription();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS);

      const track = yield* startTrack;

      yield* TestClock.adjust(Duration.seconds(11));
      yield* Effect.fromNullable(fake.sockets[0]).pipe(
        Effect.flatMap((socket) => socket.results.fail(closedError)),
      );
      yield* settle;
      yield* TestClock.adjust(Duration.seconds(1));
      yield* settle;

      expect(track.states).toEqual(["open", "down", "open"]);
      expect(fake.connects.count).toBe(2);

      yield* Fiber.interrupt(track.fiber);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect("stops reconnecting after six retries, goes down and re-arms a minute later", () => {
    const fake = makeFakeTranscription({ failConnects: true });

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS);

      const track = yield* startTrack;

      yield* Effect.forEach(
        Array.range(1, 80),
        () => TestClock.adjust(Duration.seconds(1)).pipe(Effect.zipRight(settle)),
        { discard: true },
      );

      expect(fake.connects.count).toBe(7);
      expect(track.states).toEqual(["down"]);

      yield* Effect.forEach(
        Array.range(1, 61),
        () => TestClock.adjust(Duration.seconds(1)).pipe(Effect.zipRight(settle)),
        { discard: true },
      );

      expect(fake.connects.count).toBeGreaterThanOrEqual(8);

      yield* Fiber.interrupt(track.fiber);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect("finishes the socket and ends the track when it is told to stop", () => {
    const fake = makeFakeTranscription();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS);

      const track = yield* startTrack;

      yield* Deferred.succeed(track.stop, undefined);
      yield* settle;

      const exit = yield* Fiber.await(track.fiber);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(fake.sockets[0]?.finished).toBe(true);
      expect(fake.connects.count).toBe(1);
    }).pipe(Effect.provide(fake.layer));
  });
});
