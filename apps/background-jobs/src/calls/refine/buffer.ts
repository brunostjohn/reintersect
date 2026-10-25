import type { BufferChunk, BufferedTrack, TrackAudio } from "./types.ts";
import { callLiveBufferKey } from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Order, pipe, Record, Schema } from "effect";
import { concatPcm } from "#calls/live/pcmRing";
import { REFINE_BUCKET, refineWavKey } from "./constants.ts";
import { audioSpans, PCM_SAMPLES_PER_MS } from "./timeline.ts";

const BufferEntrySchema = Schema.Struct({
  trackSid: Schema.String,
  deviceParticipantId: Schema.String,
  chunk: Schema.NumberFromString,
  startMs: Schema.NumberFromString,
  endMs: Schema.NumberFromString,
  objectKey: Schema.String,
});

type BufferEntry = typeof BufferEntrySchema.Type;

const byChunk = Order.mapInput(Order.number, ({ chunk }: BufferChunk) => chunk);

const toTrack = (entries: Array.NonEmptyReadonlyArray<BufferEntry>): BufferedTrack => {
  const first = Array.headNonEmpty(entries);

  return {
    trackSid: first.trackSid,
    deviceParticipantId: first.deviceParticipantId,
    chunks: pipe(
      entries,
      Array.map(
        ({ chunk, startMs, endMs, objectKey }): BufferChunk => ({
          chunk,
          startMs,
          endMs,
          objectKey,
        }),
      ),
      Array.sort(byChunk),
      Array.dedupeWith((left, right) => left.objectKey === right.objectKey),
    ),
  };
};

export const readBufferedTracks = Effect.fn("calls.refine.readBufferedTracks")(function* (
  callId: string,
) {
  const redis = yield* RedisClientService;

  const entries = yield* redis.stream.xrange({ key: callLiveBufferKey(callId) });

  return pipe(
    entries,
    Array.filterMap(({ fields }) => Schema.decodeUnknownOption(BufferEntrySchema)(fields)),
    Array.groupBy(({ trackSid }) => trackSid),
    Record.values,
    Array.map(toTrack),
  );
});

export const hasRoomBuffer = Effect.fn("calls.refine.hasRoomBuffer")(function* (callId: string) {
  const redis = yield* RedisClientService;

  return (yield* redis.stream.xlen(callLiveBufferKey(callId))) > 0;
});

const toPcm = (bytes: Uint8Array) =>
  bytes.byteOffset % 2 === 0
    ? new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2))
    : new Int16Array(bytes.slice().buffer, 0, Math.floor(bytes.byteLength / 2));

export const loadTrackAudio = Effect.fn("calls.refine.loadTrackAudio")(function* (
  track: BufferedTrack,
) {
  const s3 = yield* S3Service;

  const parts = yield* Effect.forEach(
    track.chunks,
    ({ objectKey, startMs }) =>
      s3
        .readFile({ bucket: REFINE_BUCKET, key: objectKey })
        .pipe(Effect.map((bytes) => ({ callStartMs: startMs, pcm: toPcm(bytes) }))),
    { concurrency: 4 },
  );
  const spans = audioSpans(
    Array.map(parts, ({ callStartMs, pcm: part }) => ({ callStartMs, samples: part.length })),
  );
  const pcm = concatPcm(Array.map(parts, ({ pcm: part }) => part));

  yield* Effect.annotateCurrentSpan({
    "call.track_sid": track.trackSid,
    "call.refine.chunks": parts.length,
    "call.refine.audio_ms": pcm.length / PCM_SAMPLES_PER_MS,
  });

  return { pcm, spans, durationMs: pcm.length / PCM_SAMPLES_PER_MS } satisfies TrackAudio;
});

export const discardRoomBuffer = Effect.fn("calls.refine.discardRoomBuffer")(function* (
  callId: string,
) {
  const s3 = yield* S3Service;
  const redis = yield* RedisClientService;

  const tracks = yield* readBufferedTracks(callId);
  const keys = Array.flatMap(tracks, ({ trackSid, chunks }) => [
    refineWavKey({ callId, trackSid }),
    ...Array.map(chunks, ({ objectKey }) => objectKey),
  ]);

  yield* Effect.annotateCurrentSpan({
    "call.id": callId,
    "call.refine.deleted_objects": keys.length,
  });
  yield* s3
    .deleteFiles({ bucket: REFINE_BUCKET, keys })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(keys)));
  yield* redis.delete(callLiveBufferKey(callId));

  return keys.length;
});
