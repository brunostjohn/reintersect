import type { RedisError } from "@reintersect/effect/errors";
import type { Paid } from "#middleware/index";
import type { CallPreconnectAudioInvalidReason } from "./errors";
import { HttpApiError } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember, memberIdentity, requireRow } from "@reintersect/effect/calls";
import {
  CALL_PRECONNECT_MAX_BYTES,
  CALL_PRECONNECT_TTL,
  type CallPreconnectCapture,
  type CallPreconnectKeyOptions,
  CallPreconnectMarker,
  callPreconnectAudioKey,
  callPreconnectMarkerKey,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { CallPreconnectAudioInvalidError, CallPreconnectRefusedError } from "./errors";

type CallPreconnectAuth = Pick<Paid, "member" | "org">;

const StoredMarker = Schema.parseJson(CallPreconnectMarker);

const AUDIO_RULES: ReadonlyArray<
  readonly [CallPreconnectAudioInvalidReason, (byteLength: number) => boolean]
> = [
  ["empty", (byteLength) => byteLength === 0],
  ["tooLong", (byteLength) => byteLength > CALL_PRECONNECT_MAX_BYTES],
  ["oddLength", (byteLength) => byteLength % 2 !== 0],
];

const redisUnavailable = (error: RedisError) =>
  Effect.logWarning("The room recording could not be kept", { error }).pipe(
    Effect.zipRight(new HttpApiError.ServiceUnavailable()),
  );

interface PreconnectDeviceOptions {
  readonly auth: CallPreconnectAuth;
  readonly callId: string;
}

const requirePresentRoomDevice = Effect.fn("calls.preconnect.requireRoomDevice")(function* ({
  auth,
  callId,
}: PreconnectDeviceOptions) {
  const db = yield* PrismaService;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  if (call.status !== "live") {
    return yield* new CallPreconnectRefusedError({ callId, reason: "notLive" });
  }

  const identity = memberIdentity(auth.member.id);

  yield* db.callParticipant
    .findFirst({
      where: { callId, identity, kind: "member", present: true, roomDevice: true },
      select: { id: true },
    })
    .pipe(requireRow(() => new CallPreconnectRefusedError({ callId, reason: "notRoomDevice" })));

  return { callId, identity } satisfies CallPreconnectKeyOptions;
});

const writeMarker = Effect.fn("calls.preconnect.writeMarker")(function* (
  keys: CallPreconnectKeyOptions,
  marker: CallPreconnectMarker,
) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(StoredMarker)(marker).pipe(Effect.orDie);

  yield* redis.set(callPreconnectMarkerKey(keys), encoded, { expire: CALL_PRECONNECT_TTL });
});

export const startCallPreconnect = Effect.fn("calls.preconnect.start")(function* ({
  auth,
  callId,
}: PreconnectDeviceOptions) {
  yield* Effect.annotateCurrentSpan({ "call.id": callId });

  const keys = yield* requirePresentRoomDevice({ auth, callId });
  const startedAt = yield* Clock.currentTimeMillis;

  yield* writeMarker(keys, { startedAt, capture: null }).pipe(
    Effect.catchTag("RedisError", redisUnavailable),
  );
});

export interface UploadCallPreconnectOptions extends PreconnectDeviceOptions {
  readonly capture: CallPreconnectCapture;
  readonly audio: Uint8Array;
}

export const uploadCallPreconnect = Effect.fn("calls.preconnect.upload")(function* ({
  auth,
  callId,
  capture,
  audio,
}: UploadCallPreconnectOptions) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({
    "call.id": callId,
    "call.preconnect.bytes": audio.byteLength,
    "call.preconnect.duration_ms": capture.durationMs,
  });

  const keys = yield* requirePresentRoomDevice({ auth, callId });

  yield* pipe(
    AUDIO_RULES,
    Array.findFirst(([, violates]) => violates(audio.byteLength)),
    Option.match({
      onNone: () => Effect.void,
      onSome: ([reason]) => Effect.fail(new CallPreconnectAudioInvalidError({ callId, reason })),
    }),
  );

  const nowMs = yield* Clock.currentTimeMillis;

  yield* Effect.gen(function* () {
    const stored = yield* redis.get(callPreconnectMarkerKey(keys));
    const startedAt = pipe(
      Option.fromNullable(stored),
      Option.flatMap(Schema.decodeUnknownOption(StoredMarker)),
      Option.match({ onNone: () => nowMs, onSome: (marker) => marker.startedAt }),
    );

    yield* redis.setBytes(callPreconnectAudioKey(keys), audio, { expire: CALL_PRECONNECT_TTL });
    yield* writeMarker(keys, { startedAt, capture });
  }).pipe(Effect.catchTag("RedisError", redisUnavailable));
});
