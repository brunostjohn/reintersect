import type { RoomPreconnect } from "./types";
import type { TimedFrame } from "./voiceTypes";
import {
  type CallPreconnectKeyOptions,
  CallPreconnectMarker,
  callPreconnectAudioKey,
  callPreconnectMarkerKey,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  Array,
  Chunk,
  Clock,
  Duration,
  Effect,
  Fiber,
  Option,
  pipe,
  Ref,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { PCM_SAMPLES_PER_MS } from "./pcmRing";

export const PRECONNECT_WAIT_MAX = Duration.seconds(20);

export const PRECONNECT_LIVE_WAIT_MAX = Duration.seconds(5);

export const PRECONNECT_POLL = Duration.millis(250);

export const PRECONNECT_FRAME_MS = 100;

const LIVE_FRAME_BACKLOG = 4096;

const StoredMarker = Schema.parseJson(CallPreconnectMarker);

const isUploaded = (marker: Option.Option<CallPreconnectMarker>) =>
  Option.exists(marker, ({ capture }) => capture !== null);

export const makeRoomPreconnect = Effect.fn("calls.live.roomPreconnect")(function* (
  keys: CallPreconnectKeyOptions,
) {
  const redis = yield* RedisClientService;

  const markerKey = callPreconnectMarkerKey(keys);
  const audioKey = callPreconnectAudioKey(keys);
  const readMarker = redis
    .get(markerKey)
    .pipe(
      Effect.map((stored) =>
        pipe(Option.fromNullable(stored), Option.flatMap(Schema.decodeUnknownOption(StoredMarker))),
      ),
    );
  const forget = redis
    .unlink([markerKey, audioKey])
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Could not clear a room recording, leaving it to expire", { error }),
      ),
    );

  const take = Effect.fn("calls.live.takePreconnect")(
    function* (liveFromMs: number) {
      yield* Effect.annotateCurrentSpan({ "call.id": keys.callId });

      const marker = yield* readMarker;

      if (Option.isNone(marker)) return Option.none<RoomPreconnect>();

      const nowMs = yield* Clock.currentTimeMillis;
      const remainingMs = marker.value.startedAt + Duration.toMillis(PRECONNECT_WAIT_MAX) - nowMs;

      if (remainingMs <= 0) return yield* Effect.as(forget, Option.none<RoomPreconnect>());

      const waitMs = Math.min(
        remainingMs,
        liveFromMs + Duration.toMillis(PRECONNECT_LIVE_WAIT_MAX) - nowMs,
      );
      const settled = yield* Effect.repeat(readMarker, {
        schedule: Schedule.spaced(PRECONNECT_POLL).pipe(
          Schedule.upTo(Duration.millis(Math.max(0, waitMs - Duration.toMillis(PRECONNECT_POLL)))),
          Schedule.zipRight(Schedule.identity<Option.Option<CallPreconnectMarker>>()),
        ),
        until: isUploaded,
      });
      const capture = Option.flatMapNullable(settled, ({ capture: uploaded }) => uploaded);
      const bytes = yield* Option.match(capture, {
        onNone: () => Effect.succeed(Option.none<Uint8Array>()),
        onSome: () => Effect.map(redis.getBytes(audioKey), Option.fromNullable),
      });

      const settledMs = yield* Clock.currentTimeMillis;

      yield* forget;
      yield* Effect.annotateCurrentSpan({
        "call.preconnect.bytes": Option.match(bytes, {
          onNone: () => 0,
          onSome: ({ byteLength }) => byteLength,
        }),
        "call.preconnect.waited_ms": settledMs - nowMs,
      });

      return Option.all({
        pcm: Option.map(
          bytes,
          (audio) =>
            new Int16Array(audio.buffer, audio.byteOffset, Math.floor(audio.byteLength / 2)),
        ),
        capture,
      });
    },
    (effect) =>
      effect.pipe(
        Effect.catchTag("RedisError", (error) =>
          Effect.logWarning("Could not read the room recording, starting from live audio", {
            error,
          }).pipe(Effect.as(Option.none<RoomPreconnect>())),
        ),
      ),
  );

  return { take };
});

export interface StampArrivalOptions {
  readonly audio: Stream.Stream<Int16Array>;
  readonly timelineOriginMs: number;
  readonly heldSinceMs?: number;
}

export const stampArrival = ({ audio, timelineOriginMs, heldSinceMs }: StampArrivalOptions) => {
  const stamp = (wallMs: number, pcm: Int16Array): TimedFrame => ({
    atMs: wallMs - timelineOriginMs,
    wallMs,
    pcm,
  });

  return Stream.unwrap(
    Effect.gen(function* () {
      const openedMs = yield* Clock.currentTimeMillis;

      const backlog = yield* Ref.make(
        Option.filter(Option.fromNullable(heldSinceMs), (sinceMs) => sinceMs < openedMs),
      );

      return audio.pipe(
        Stream.mapChunksEffect((chunk) =>
          Effect.gen(function* () {
            const nowMs = yield* Clock.currentTimeMillis;
            const held = yield* Ref.get(backlog);

            const [cursor, frames] = Array.mapAccum(
              Chunk.toReadonlyArray(chunk),
              held,
              (fromMs, pcm) =>
                Option.match(fromMs, {
                  onNone: () => [Option.none<number>(), stamp(nowMs, pcm)] as const,
                  onSome: (atMs) =>
                    [
                      Option.liftPredicate(
                        atMs + pcm.length / PCM_SAMPLES_PER_MS,
                        (nextMs) => nextMs < openedMs,
                      ),
                      stamp(atMs, pcm),
                    ] as const,
                }),
            );

            yield* Ref.set(backlog, cursor);

            return Chunk.fromIterable(frames);
          }),
        ),
      );
    }),
  );
};

export interface PreconnectFramesOptions {
  readonly preconnect: RoomPreconnect;
  readonly endWallMs: number;
  readonly timelineOriginMs: number;
}

export const preconnectFrames = ({
  preconnect: { pcm, capture },
  endWallMs,
  timelineOriginMs,
}: PreconnectFramesOptions) => {
  const frameSamples = PRECONNECT_FRAME_MS * PCM_SAMPLES_PER_MS;
  const overlapSamples = (capture.rttMs / 2) * PCM_SAMPLES_PER_MS;
  const kept = pcm.subarray(0, Math.max(0, pcm.length - overlapSamples));
  const count = Math.ceil(kept.length / frameSamples);
  const startWallMs = endWallMs - kept.length / PCM_SAMPLES_PER_MS;

  if (count === 0) return Array.empty<TimedFrame>();

  return Array.makeBy(count, (index): TimedFrame => {
    const wallMs = startWallMs + index * PRECONNECT_FRAME_MS;

    return {
      atMs: wallMs - timelineOriginMs,
      wallMs,
      pcm: kept.subarray(index * frameSamples, (index + 1) * frameSamples),
    };
  });
};

export interface WithPreconnectOptions {
  readonly live: Stream.Stream<TimedFrame>;
  readonly preconnect: (liveFromMs: number) => Effect.Effect<Option.Option<RoomPreconnect>>;
  readonly timelineOriginMs: number;
}

export const withPreconnect = ({ live, preconnect, timelineOriginMs }: WithPreconnectOptions) =>
  Stream.unwrapScoped(
    Effect.gen(function* () {
      const pull = yield* Stream.toPull(live);
      const first = yield* Effect.option(Effect.repeat(pull, { until: Chunk.isNonEmpty }));

      if (Option.isNone(first)) return Stream.empty;

      const held = yield* Ref.make({ waiting: true, frames: Chunk.empty<TimedFrame>() });

      const holding = yield* pull.pipe(
        Effect.flatMap((chunk) =>
          Ref.modify(held, ({ waiting, frames }) => {
            const appended = Chunk.appendAll(frames, chunk);

            return [
              waiting,
              {
                waiting,
                frames: waiting ? Chunk.takeRight(appended, LIVE_FRAME_BACKLOG) : appended,
              },
            ] as const;
          }),
        ),
        Effect.repeat({ while: (waiting: boolean) => waiting }),
        Effect.isFailure,
        Effect.forkScoped,
      );

      const liveFrom = Chunk.head(first.value);
      const taken = yield* Effect.transposeMapOption(liveFrom, ({ wallMs }) =>
        preconnect(wallMs),
      ).pipe(Effect.map(Option.flatten));
      const early = yield* Ref.modify(
        held,
        ({ frames }) => [frames, { waiting: false, frames: Chunk.empty<TimedFrame>() }] as const,
      );
      const prefix = Option.match(Option.all({ recorded: taken, live: liveFrom }), {
        onNone: () => Array.empty<TimedFrame>(),
        onSome: ({ recorded, live: { wallMs } }) =>
          preconnectFrames({ preconnect: recorded, endWallMs: wallMs, timelineOriginMs }),
      });
      const rest = Fiber.join(holding).pipe(
        Effect.zipWith(Ref.get(held), (ended, { frames: late }) =>
          Stream.fromChunk(late).pipe(
            Stream.concat(ended ? Stream.empty : Stream.repeatEffectChunkOption(pull)),
          ),
        ),
      );

      yield* Effect.transposeMapOption(taken, ({ pcm, capture }) =>
        Effect.logInfo("Prepended the audio a room recorded before the listener joined", {
          preconnectMs: Math.round(pcm.length / PCM_SAMPLES_PER_MS),
          recordedMs: capture.durationMs,
          trimmedMs: capture.rttMs / 2,
        }),
      );

      return Stream.fromIterable(prefix).pipe(
        Stream.concat(Stream.fromChunk(first.value)),
        Stream.concat(Stream.fromChunk(early)),
        Stream.concat(Stream.unwrap(rest)),
      );
    }),
  );
