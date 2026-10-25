import type {
  LiveTranscriptionConnection,
  LiveTranscriptionResult,
} from "@reintersect/effect/services";
import type { SendClock } from "./sendClock";
import type { LiveSegmentDraft, LiveTrack, TrackSocketState } from "./types";
import type { TimedFrame } from "./voiceTypes";
import { createId } from "@paralleldrive/cuid2";
import { LiveTranscription } from "@reintersect/effect/services";
import {
  Array,
  Chunk,
  Clock,
  Deferred,
  Duration,
  Effect,
  Option,
  pipe,
  Ref,
  Schedule,
  Stream,
  SynchronizedRef,
} from "effect";
import { withCallEventSpan } from "./eventSpan";
import { EMPTY_SEND_CLOCK, pruneBefore, recordSend, wallMsAt } from "./sendClock";

const SAMPLE_RATE = 16_000;
const SAMPLES_PER_MS = SAMPLE_RATE / 1000;
const BATCH_FRAMES = 10;
const BATCH_WINDOW = Duration.millis(100);
const KEEPALIVE_INTERVAL = Duration.seconds(5);
const FINISH_GRACE = Duration.seconds(1);
const STABLE_SOCKET = Duration.seconds(10);
const PENDING_BATCHES_MAX = 300;

export const TRACK_REARM_INTERVAL = Duration.minutes(1);

export const TRACK_RECONNECT_SCHEDULE = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(6)),
);

interface OpenSocket {
  readonly connection: LiveTranscriptionConnection;
  readonly clock: Ref.Ref<SendClock>;
}

interface SocketSlot {
  readonly socket: Option.Option<OpenSocket>;
  readonly pending: ReadonlyArray<Chunk.Chunk<TimedFrame>>;
}

type AttemptOutcome = "finished" | "dropped" | "rearmed";

const toPcm = (frames: Chunk.Chunk<TimedFrame>) => {
  const merged = new Int16Array(Chunk.reduce(frames, 0, (total, { pcm }) => total + pcm.length));

  Chunk.reduce(frames, 0, (offset, { pcm }) => {
    merged.set(pcm, offset);
    return offset + pcm.length;
  });

  return merged;
};

export interface RunTrackTranscriptionOptions<R> {
  readonly track: LiveTrack;
  readonly audio: Stream.Stream<TimedFrame>;
  readonly stop: Effect.Effect<void>;
  readonly keyterms: ReadonlyArray<string>;
  readonly timelineOriginMs: number;
  readonly onResult: (draft: LiveSegmentDraft) => Effect.Effect<void, never, R>;
  readonly onState: (state: TrackSocketState) => Effect.Effect<void, never, R>;
}

export const runTrackTranscription = Effect.fn("calls.live.trackTranscription")(function* <R>({
  track,
  audio,
  stop,
  keyterms,
  timelineOriginMs,
  onResult,
  onState,
}: RunTrackTranscriptionOptions<R>) {
  const transcription = yield* LiveTranscription;

  yield* Effect.annotateCurrentSpan({ "call.track_sid": track.trackSid });

  const slot = yield* SynchronizedRef.make<SocketSlot>({ socket: Option.none(), pending: [] });
  const utterance = yield* Ref.make(Option.none<string>());
  const pumpDone = yield* Deferred.make<void>();

  const transmit = Effect.fnUntraced(function* (
    socket: OpenSocket,
    frames: Chunk.Chunk<TimedFrame>,
  ) {
    const pcm = toPcm(frames);
    const wallMs = Option.match(Chunk.head(frames), {
      onNone: () => 0,
      onSome: (first) => first.wallMs,
    });

    yield* Ref.update(socket.clock, (clock) =>
      recordSend({ clock, durationMs: pcm.length / SAMPLES_PER_MS, wallMs }),
    );
    yield* socket.connection
      .send(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength))
      .pipe(Effect.catchTag("LiveTranscriptionError", () => Effect.void));
  }, withCallEventSpan("calls.live.sendAudio"));

  const sendBatch = (frames: Chunk.Chunk<TimedFrame>) =>
    SynchronizedRef.updateEffect(slot, (current) =>
      Option.match(current.socket, {
        onNone: () =>
          Effect.succeed({
            ...current,
            pending: Array.takeRight(Array.append(current.pending, frames), PENDING_BATCHES_MAX),
          }),
        onSome: (socket) => Effect.as(transmit(socket, frames), current),
      }),
    );

  const openSlot = (socket: OpenSocket) =>
    SynchronizedRef.updateEffect(slot, ({ pending }) =>
      Effect.forEach(pending, (frames) => transmit(socket, frames), { discard: true }).pipe(
        Effect.as<SocketSlot>({ socket: Option.some(socket), pending: [] }),
      ),
    );

  const utteranceId = Ref.get(utterance).pipe(
    Effect.flatMap(
      Option.match({
        onSome: Effect.succeed,
        onNone: () =>
          Effect.sync(createId).pipe(Effect.tap((id) => Ref.set(utterance, Option.some(id)))),
      }),
    ),
  );

  const handleResult = Effect.fnUntraced(function* (
    socket: OpenSocket,
    result: LiveTranscriptionResult,
  ) {
    if (result.kind === "utteranceEnd") return;

    const text = result.text.trim();
    const startOffsetMs = result.startSeconds * 1000;
    const endOffsetMs = result.endSeconds * 1000;
    const closeUtterance = Effect.when(
      Ref.set(utterance, Option.none()).pipe(
        Effect.zipRight(Ref.update(socket.clock, (latest) => pruneBefore(latest, endOffsetMs))),
      ),
      () => result.final,
    );

    if (text.length === 0) {
      yield* closeUtterance;
      return;
    }

    const id = yield* utteranceId;
    const clock = yield* Ref.get(socket.clock);
    const timeline = (offsetMs: number) =>
      pipe(
        wallMsAt(clock, offsetMs),
        Option.map((wallMs) => Math.max(0, Math.round(wallMs - timelineOriginMs))),
        Option.getOrElse(() => 0),
      );

    yield* closeUtterance;
    yield* onResult({
      ...track,
      id,
      startMs: timeline(startOffsetMs),
      endMs: timeline(endOffsetMs),
      text,
      confidence: result.confidence,
      wordCount: Array.isNonEmptyReadonlyArray(result.words)
        ? result.words.length
        : text.split(/\s+/).length,
      final: result.final,
      words: Array.map(result.words, (word) => ({
        startMs: timeline(word.startSeconds * 1000),
        endMs: timeline(word.endSeconds * 1000),
        text: word.word,
        confidence: word.confidence,
      })),
    });
  }, withCallEventSpan("calls.live.trackResult"));

  const attempt = Effect.gen(function* () {
    const connection = yield* transcription.connect({
      encoding: "linear16",
      sampleRate: SAMPLE_RATE,
      channels: 1,
      keyterms,
    });
    const socket = { connection, clock: yield* Ref.make(EMPTY_SEND_CLOCK) };
    const openedAtMs = yield* Clock.currentTimeMillis;

    yield* openSlot(socket);
    yield* Effect.addFinalizer(() =>
      SynchronizedRef.update(slot, (current) => ({ ...current, socket: Option.none() })),
    );
    yield* onState("open");
    yield* Effect.sleep(KEEPALIVE_INTERVAL).pipe(
      Effect.zipRight(connection.keepAlive),
      Effect.forever,
      Effect.catchTag("LiveTranscriptionError", () => Effect.void),
      Effect.forkScoped,
    );

    const consume = connection.results.pipe(
      Stream.runForEach((result) => handleResult(socket, result)),
      Effect.as<AttemptOutcome>("finished"),
      Effect.catchTag("LiveTranscriptionError", (error) =>
        Effect.gen(function* () {
          const nowMs = yield* Clock.currentTimeMillis;

          yield* Effect.logWarning("The live transcription socket dropped", {
            reason: error.reason,
            trackSid: track.trackSid,
          });

          if (nowMs - openedAtMs < Duration.toMillis(STABLE_SOCKET)) return yield* error;

          return "dropped" satisfies AttemptOutcome;
        }),
      ),
    );
    const finishOnStop = Deferred.await(pumpDone).pipe(
      Effect.zipRight(
        connection.finish.pipe(Effect.catchTag("LiveTranscriptionError", () => Effect.void)),
      ),
      Effect.zipRight(Effect.sleep(FINISH_GRACE)),
      Effect.as<AttemptOutcome>("finished"),
    );

    return yield* Effect.raceFirst(consume, finishOnStop);
  }).pipe(Effect.scoped);

  const cycle = Effect.gen(function* () {
    if (yield* Deferred.isDone(pumpDone)) return "finished" satisfies AttemptOutcome;

    const outcome = yield* attempt.pipe(
      Effect.retry({ schedule: TRACK_RECONNECT_SCHEDULE, while: (error) => error.retryable }),
    );

    yield* Effect.when(onState("down"), () => outcome === "dropped");

    return outcome;
  }).pipe(
    Effect.catchTag("LiveTranscriptionError", (error) =>
      onState("down").pipe(
        Effect.zipRight(
          Effect.logWarning("Live transcription is unavailable for a track, re-arming", {
            reason: error.reason,
            trackSid: track.trackSid,
          }),
        ),
        Effect.zipRight(Effect.sleep(TRACK_REARM_INTERVAL)),
        Effect.as<AttemptOutcome>("rearmed"),
      ),
    ),
  );

  const stoppedWhileDisconnected = Deferred.await(pumpDone).pipe(
    Effect.zipRight(SynchronizedRef.get(slot)),
    Effect.flatMap(({ socket }) =>
      Option.match(socket, {
        onNone: () => Effect.void,
        onSome: () => Effect.never,
      }),
    ),
  );

  yield* audio.pipe(
    Stream.interruptWhen(stop),
    Stream.groupedWithin(BATCH_FRAMES, BATCH_WINDOW),
    Stream.runForEach(sendBatch),
    Effect.ensuring(Deferred.succeed(pumpDone, undefined)),
    Effect.forkScoped,
  );

  yield* Effect.raceFirst(
    cycle.pipe(Effect.repeat({ until: (outcome) => outcome === "finished" }), Effect.asVoid),
    stoppedWhileDisconnected,
  );
}, Effect.scoped);
