import type { TimedFrame } from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import { callLiveBufferKey } from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Deferred, Effect, Layer } from "effect";
import { makeRoomBuffer } from "#calls/live/roomBuffer";

const TRACK_SID = "TR_room";

const DEVICE_ID = "participant-room";

const frameAt = (atMs: number, durationMs: number): TimedFrame => ({
  atMs,
  wallMs: atMs,
  pcm: new Int16Array(durationMs * 16),
});

const keyOf = (callId: string, chunk: number) =>
  `voice/buffers/${callId}/${TRACK_SID}/${chunk}.pcm`;

interface FakeS3Options {
  readonly uploaded: string[];
  readonly sizes?: number[];
  readonly pause?: Effect.Effect<void>;
}

const s3Layer = ({ uploaded, sizes = [], pause = Effect.void }: FakeS3Options) =>
  Layer.succeed(S3Service, {
    uploadFile: ({ key, file }: { readonly key: string; readonly file: Uint8Array }) =>
      Effect.sync(() => {
        uploaded.push(key);
        sizes.push(file.byteLength);
      }).pipe(Effect.zipRight(pause)),
  } as never);

const bufferFor = (callId: string) =>
  makeRoomBuffer({ callId, trackSid: TRACK_SID, deviceParticipantId: DEVICE_ID });

describe("room buffer", () => {
  it.effect("keys chunks by their start on the call timeline and drains the rest on close", () => {
    const uploaded: string[] = [];
    const callId = "call-room-buffer-keys";

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* Effect.scoped(
        Effect.gen(function* () {
          const buffer = yield* bufferFor(callId);

          yield* Effect.forEach(
            Array.range(0, 6),
            (index) => buffer.write(frameAt(index * 10_000, 10_000)),
            { discard: true },
          );
        }),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          const buffer = yield* bufferFor(callId);

          yield* buffer.write(frameAt(90_000, 10_000));
        }),
      );

      const entries = yield* redis.stream.xrange({ key: callLiveBufferKey(callId) });

      expect(uploaded).toStrictEqual([
        keyOf(callId, 0),
        keyOf(callId, 60_000),
        keyOf(callId, 90_000),
      ]);
      expect(Array.map(entries, ({ fields }) => fields)).toStrictEqual([
        {
          trackSid: TRACK_SID,
          deviceParticipantId: DEVICE_ID,
          chunk: "0",
          startMs: "0",
          endMs: "60000",
          objectKey: keyOf(callId, 0),
        },
        {
          trackSid: TRACK_SID,
          deviceParticipantId: DEVICE_ID,
          chunk: "60000",
          startMs: "60000",
          endMs: "70000",
          objectKey: keyOf(callId, 60_000),
        },
        {
          trackSid: TRACK_SID,
          deviceParticipantId: DEVICE_ID,
          chunk: "90000",
          startMs: "90000",
          endMs: "100000",
          objectKey: keyOf(callId, 90_000),
        },
      ]);
    }).pipe(Effect.provide(Layer.merge(s3Layer({ uploaded }), RedisTestLayer)));
  });

  it.effect("starts the first chunk at the timeline origin and drops audio from before it", () => {
    const uploaded: string[] = [];
    const sizes: number[] = [];
    const callId = "call-room-buffer-origin";

    return Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* Effect.scoped(
        Effect.gen(function* () {
          const buffer = yield* bufferFor(callId);

          yield* buffer.write(frameAt(-5000, 1000));
          yield* buffer.write(frameAt(-2000, 10_000));
        }),
      );

      const entries = yield* redis.stream.xrange({ key: callLiveBufferKey(callId) });

      expect(uploaded).toStrictEqual([keyOf(callId, 0)]);
      expect(sizes).toStrictEqual([8000 * 16 * 2]);
      expect(Array.map(entries, ({ fields }) => fields)).toStrictEqual([
        {
          trackSid: TRACK_SID,
          deviceParticipantId: DEVICE_ID,
          chunk: "0",
          startMs: "0",
          endMs: "8000",
          objectKey: keyOf(callId, 0),
        },
      ]);
    }).pipe(Effect.provide(Layer.merge(s3Layer({ uploaded, sizes }), RedisTestLayer)));
  });

  it.effect("drops chunks it cannot queue while uploads are behind", () => {
    const uploaded: string[] = [];
    const callId = "call-room-buffer-backlog";

    return Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const gate = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const buffer = yield* bufferFor(callId);
          const spool = (atMs: number) =>
            buffer.write(frameAt(atMs, 1000)).pipe(Effect.zipRight(buffer.cut));

          yield* spool(0);
          yield* Deferred.await(started);
          yield* Effect.forEach([10_000, 20_000, 30_000, 40_000], spool, { discard: true });
          yield* Deferred.succeed(gate, undefined);
        }),
      ).pipe(
        Effect.provide(
          s3Layer({
            uploaded,
            pause: Deferred.succeed(started, undefined).pipe(Effect.zipRight(Deferred.await(gate))),
          }),
        ),
      );

      expect(uploaded).toStrictEqual([
        keyOf(callId, 0),
        keyOf(callId, 10_000),
        keyOf(callId, 20_000),
      ]);
    }).pipe(Effect.provide(RedisTestLayer));
  });
});
