import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_TEAM_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  CALL_PRECONNECT_MAX_BYTES,
  callPreconnectAudioKey,
  callPreconnectMarkerKey,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Exit, TestClock } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { startCallPreconnect, uploadCallPreconnect } from "./preconnect";

const FABIA_IDENTITY = `member:${FABIA_MEMBER_ID}`;
const STARTED_AT_MS = Date.parse("2026-10-24T09:00:00.000Z");
const CAPTURE = { durationMs: 6000, rttMs: 120 };

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

interface SeedDeviceOptions {
  readonly status?: "live" | "ended";
  readonly teamId?: string;
  readonly present?: boolean;
  readonly roomDevice?: boolean;
}

const seedDevice = Effect.fn("test.seedPreconnectDevice")(function* ({
  status = "live",
  teamId,
  present = true,
  roomDevice = true,
}: SeedDeviceOptions = {}) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, status, teamId, startedAt: new Date(0) });
  yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: FABIA_IDENTITY,
      memberId: FABIA_MEMBER_ID,
      present,
      roomDevice,
    },
  });

  return callId;
});

const pcmBytes = (samples: number) => new Uint8Array(new Int16Array(samples).fill(7).buffer);

const storedKeys = Effect.fn("test.preconnectKeys")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const keys = { callId, identity: FABIA_IDENTITY };
  const marker = yield* redis.get(callPreconnectMarkerKey(keys));
  const audio = yield* redis.getBytes(callPreconnectAudioKey(keys));
  const ttls = yield* Effect.promise(() =>
    Promise.all([
      redis.getConnection.ttl(callPreconnectMarkerKey(keys)),
      redis.getConnection.ttl(callPreconnectAudioKey(keys)),
    ]),
  );

  return { marker: marker === null ? null : JSON.parse(marker), audio, ttls };
});

describe("startCallPreconnect", () => {
  it.effect("marks the room device's recording as pending for two minutes", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(STARTED_AT_MS);

      const callId = yield* seedDevice();

      yield* startCallPreconnect({ auth: FABIA_AUTH, callId });

      const stored = yield* storedKeys(callId);

      expect(stored.marker).toStrictEqual({ startedAt: STARTED_AT_MS, capture: null });
      expect(stored.audio).toBeNull();
      expect(stored.ttls[0]).toBeGreaterThan(110);
      expect(stored.ttls[0]).toBeLessThanOrEqual(120);
    }).pipe(provide),
  );

  it.effect("refuses a member whose device isn't the room, or isn't in the room", () =>
    Effect.gen(function* () {
      const personal = yield* seedDevice({ roomDevice: false });
      const gone = yield* seedDevice({ present: false });

      const refusals = yield* Effect.forEach([personal, gone], (callId) =>
        startCallPreconnect({ auth: FABIA_AUTH, callId }).pipe(Effect.flip),
      );

      expect(refusals).toMatchObject([
        { _tag: "CallPreconnectRefusedError", callId: personal, reason: "notRoomDevice" },
        { _tag: "CallPreconnectRefusedError", callId: gone, reason: "notRoomDevice" },
      ]);
      expect((yield* storedKeys(personal)).marker).toBeNull();
      expect((yield* storedKeys(gone)).marker).toBeNull();
    }).pipe(provide),
  );

  it.effect("refuses a call that isn't live and someone outside the call's circle", () =>
    Effect.gen(function* () {
      const ended = yield* seedDevice({ status: "ended" });
      const elsewhere = yield* seedDevice({ teamId: BRUNO_TEAM_ID });

      const notLive = yield* startCallPreconnect({ auth: FABIA_AUTH, callId: ended }).pipe(
        Effect.flip,
      );
      const outsider = yield* startCallPreconnect({ auth: FABIA_AUTH, callId: elsewhere }).pipe(
        Effect.flip,
      );
      const missing = yield* startCallPreconnect({ auth: FABIA_AUTH, callId: createId() }).pipe(
        Effect.flip,
      );

      expect(notLive).toMatchObject({ _tag: "CallPreconnectRefusedError", reason: "notLive" });
      expect(outsider).toMatchObject({ _tag: "CallAccessDeniedError", reason: "notMember" });
      expect(missing).toMatchObject({ _tag: "CallNotFoundError" });
    }).pipe(provide),
  );
});

describe("uploadCallPreconnect", () => {
  it.effect("keeps the recording under the device identity and marks it uploaded", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(STARTED_AT_MS);

      const callId = yield* seedDevice();
      const audio = pcmBytes(3200);

      yield* startCallPreconnect({ auth: FABIA_AUTH, callId });
      yield* TestClock.adjust("4 seconds");
      yield* uploadCallPreconnect({ auth: FABIA_AUTH, callId, capture: CAPTURE, audio });

      const stored = yield* storedKeys(callId);

      expect(stored.marker).toStrictEqual({ startedAt: STARTED_AT_MS, capture: CAPTURE });
      expect(stored.audio).toStrictEqual(audio);
      expect(stored.ttls.every((ttl) => ttl > 110 && ttl <= 120)).toBe(true);
    }).pipe(provide),
  );

  it.effect("starts the clock at the upload when the start marker never arrived", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(STARTED_AT_MS);

      const callId = yield* seedDevice();

      yield* uploadCallPreconnect({
        auth: FABIA_AUTH,
        callId,
        capture: CAPTURE,
        audio: pcmBytes(2),
      });

      expect((yield* storedKeys(callId)).marker).toStrictEqual({
        startedAt: STARTED_AT_MS,
        capture: CAPTURE,
      });
    }).pipe(provide),
  );

  it.effect("rejects an empty, oversized or odd-length recording and takes a full 30 seconds", () =>
    Effect.gen(function* () {
      const callId = yield* seedDevice();

      const reasons = yield* Effect.forEach(
        [
          new Uint8Array(0),
          new Uint8Array(CALL_PRECONNECT_MAX_BYTES + 2),
          new Uint8Array(CALL_PRECONNECT_MAX_BYTES - 1),
        ],
        (audio) =>
          uploadCallPreconnect({ auth: FABIA_AUTH, callId, capture: CAPTURE, audio }).pipe(
            Effect.flip,
          ),
      );
      const rejected = yield* storedKeys(callId);
      const accepted = yield* uploadCallPreconnect({
        auth: FABIA_AUTH,
        callId,
        capture: CAPTURE,
        audio: new Uint8Array(CALL_PRECONNECT_MAX_BYTES),
      }).pipe(Effect.exit);

      expect(reasons).toMatchObject([
        { _tag: "CallPreconnectAudioInvalidError", reason: "empty" },
        { _tag: "CallPreconnectAudioInvalidError", reason: "tooLong" },
        { _tag: "CallPreconnectAudioInvalidError", reason: "oddLength" },
      ]);
      expect(rejected).toMatchObject({ marker: null, audio: null });
      expect(Exit.isSuccess(accepted)).toBe(true);
      expect((yield* storedKeys(callId)).audio?.byteLength).toBe(CALL_PRECONNECT_MAX_BYTES);
    }).pipe(provide),
  );

  it.effect("refuses an upload from a device that isn't the room", () =>
    Effect.gen(function* () {
      const callId = yield* seedDevice({ roomDevice: false });

      const error = yield* uploadCallPreconnect({
        auth: FABIA_AUTH,
        callId,
        capture: CAPTURE,
        audio: pcmBytes(160),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallPreconnectRefusedError", reason: "notRoomDevice" });
      expect((yield* storedKeys(callId)).audio).toBeNull();
    }).pipe(provide),
  );
});
