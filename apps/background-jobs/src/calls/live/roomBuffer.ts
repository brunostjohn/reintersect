import type { PcmSpool, TimedFrame } from "./voiceTypes";
import {
  CALL_LIVE_BUFFER_TTL,
  callLiveBufferKey,
  callRoomBufferObjectKey,
} from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Chunk, Duration, Effect, Fiber, Mailbox, Option, Ref, Stream } from "effect";
import { bestEffort } from "./fanout";
import { concatPcm, frameEndMs, PCM_SAMPLES_PER_MS } from "./pcmRing";
import { PCM_SPOOL_UPLOAD_BACKLOG, ROOM_BUFFER_CHUNK_MS } from "./voiceThresholds";

const PCM_SPOOL_BUCKET = "aphrodite";
const PCM_SPOOL_DRAIN = Duration.seconds(20);
const UPLOAD_QUEUE = { capacity: PCM_SPOOL_UPLOAD_BACKLOG, strategy: "dropping" } as const;

export interface PcmSpoolChunk {
  readonly chunk: number;
  readonly frames: Array.NonEmptyReadonlyArray<TimedFrame>;
}

export interface PcmSpoolSpan {
  readonly chunk: number;
  readonly startMs: number;
  readonly endMs: number;
}

const fromTimelineOrigin = (frame: TimedFrame) => {
  const beforeOrigin = Math.min(
    frame.pcm.length,
    Math.max(0, Math.round(-frame.atMs * PCM_SAMPLES_PER_MS)),
  );
  const kept: TimedFrame =
    beforeOrigin === 0
      ? frame
      : { atMs: 0, wallMs: frame.wallMs - frame.atMs, pcm: frame.pcm.subarray(beforeOrigin) };

  return Option.liftPredicate(kept, ({ pcm }) => pcm.length > 0);
};

const chunkSpanMs = (frames: Chunk.Chunk<TimedFrame>) =>
  Option.match(Option.all([Chunk.head(frames), Chunk.last(frames)]), {
    onNone: () => 0,
    onSome: ([first, last]) => frameEndMs(last) - first.atMs,
  });

export interface PcmSpoolOptions {
  readonly indexKey: string;
  readonly indexTtl: Duration.DurationInput;
  readonly chunkMs: number;
  readonly objectKey: (span: PcmSpoolSpan) => string;
  readonly fields: Readonly<Record<string, string>>;
  readonly failure: string;
}

export const makePcmSpool = Effect.fn("calls.live.pcmSpool")(function* (options: PcmSpoolOptions) {
  const s3 = yield* S3Service;
  const redis = yield* RedisClientService;

  const pending = yield* Ref.make(Chunk.empty<TimedFrame>());
  const uploads = yield* Mailbox.make<PcmSpoolChunk>(UPLOAD_QUEUE);

  const upload = Effect.fn("calls.live.uploadPcmSpool")(function* ({
    chunk,
    frames,
  }: PcmSpoolChunk) {
    const pcm = concatPcm(Array.map(frames, ({ pcm: part }) => part));
    const startMs = Math.round(Array.headNonEmpty(frames).atMs);
    const endMs = Math.round(frameEndMs(Array.lastNonEmpty(frames)));
    const objectKey = options.objectKey({ chunk, startMs, endMs });
    const file = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);

    yield* s3.uploadFile({
      bucket: PCM_SPOOL_BUCKET,
      key: objectKey,
      file,
      contentLength: file.byteLength,
      contentType: "application/octet-stream",
    });
    yield* redis.stream.xadd({
      key: options.indexKey,
      fields: {
        ...options.fields,
        chunk: String(chunk),
        startMs: String(startMs),
        endMs: String(endMs),
        objectKey,
      },
    });
    yield* redis.expire(options.indexKey, options.indexTtl);
  }, bestEffort(options.failure));

  const uploader = yield* Mailbox.toStream(uploads).pipe(
    Stream.runForEach(upload),
    Effect.forkScoped,
  );

  const queueUpload = (frames: Array.NonEmptyReadonlyArray<TimedFrame>) => {
    const chunk = Math.max(0, Math.round(Array.headNonEmpty(frames).atMs));

    return uploads.offer({ chunk, frames }).pipe(
      Effect.flatMap((queued) =>
        Effect.unless(
          Effect.logWarning("Dropped a spooled audio chunk because uploads are behind", {
            ...options.fields,
            chunk,
          }),
          () => queued,
        ),
      ),
      Effect.asVoid,
    );
  };

  const cut = Ref.getAndSet(pending, Chunk.empty()).pipe(
    Effect.flatMap((frames) =>
      Array.match(Chunk.toReadonlyArray(frames), {
        onEmpty: () => Effect.void,
        onNonEmpty: queueUpload,
      }),
    ),
  );

  yield* Effect.addFinalizer(() =>
    cut.pipe(
      Effect.zipRight(uploads.end),
      Effect.zipRight(Fiber.join(uploader)),
      Effect.timeout(PCM_SPOOL_DRAIN),
      Effect.ignore,
    ),
  );

  return {
    write: (frame: TimedFrame) =>
      Option.match(fromTimelineOrigin(frame), {
        onNone: () => Effect.void,
        onSome: (kept) =>
          Ref.updateAndGet(pending, Chunk.append(kept)).pipe(
            Effect.flatMap((frames) =>
              Effect.when(cut, () => chunkSpanMs(frames) >= options.chunkMs),
            ),
            Effect.asVoid,
          ),
      }),
    cut,
  } satisfies PcmSpool;
});

export interface RoomBufferOptions {
  readonly callId: string;
  readonly trackSid: string;
  readonly deviceParticipantId: string;
}

export const makeRoomBuffer = ({ callId, trackSid, deviceParticipantId }: RoomBufferOptions) =>
  makePcmSpool({
    indexKey: callLiveBufferKey(callId),
    indexTtl: CALL_LIVE_BUFFER_TTL,
    chunkMs: ROOM_BUFFER_CHUNK_MS,
    objectKey: ({ chunk }) => callRoomBufferObjectKey({ callId, trackSid, chunk }),
    fields: { trackSid, deviceParticipantId },
    failure: "Could not spool the room buffer",
  }).pipe(Effect.withSpan("calls.live.roomBuffer"));
