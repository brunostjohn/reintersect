import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { callLiveBufferKey } from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { callListenerLease } from "#calls/live/lease";
import { FINALIZE_CALL_MAX_ATTEMPT, FinalizeCall } from "#jobs/finalizeCall";
import { CallSchedulingTest } from "#testFixtures/callScheduling";

const LISTENED_FROM = new Date("2026-09-22T10:00:00.000Z");

const makeTestLayer = (deletedKeys: string[] = []) =>
  Layer.merge(
    CallTestLayer,
    Layer.succeed(S3Service, {
      deleteFiles: ({ keys }: { readonly keys: ReadonlyArray<string> }) =>
        Effect.sync(() => {
          deletedKeys.push(...keys);
        }),
    } as never),
  );

const seedListenedCall = Effect.fn("test.seedListenedCall")(function* (callId: string) {
  yield* seedCall({ callId, transcriptVersion: 1 });

  const session = yield* seedListenSession({ callId, startedAt: LISTENED_FROM });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: `${callId}-member`,
    trackSid: `TR_${callId}`,
    lines: [{ startMs: 1000, endMs: 4000, text: "We agreed the ship date." }],
  });

  return session;
});

const sessionEnd = (sessionId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callListenSession.findUniqueOrThrow({
      where: { id: sessionId },
      select: { endedAt: true, endReason: true },
    }),
  );

describe("FinalizeCall", () => {
  it.effect(
    "reschedules itself while the listener still holds the room",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        const session = yield* seedListenedCall("fin-a");
        const lease = yield* callListenerLease("fin-a");

        yield* Effect.scoped(
          lease.lock.pipe(
            Effect.zipRight(FinalizeCall.run({ callId: "fin-a", attempt: 3 }, Option.none())),
          ),
        );

        expect(yield* scheduling.getScheduled).toEqual([
          {
            kind: "finalize",
            options: { callId: "fin-a", attempt: 4, processingAttempt: 0, delayMs: 30_000 },
          },
        ]);
        expect(yield* sessionEnd(session.id)).toEqual({ endedAt: null, endReason: null });
      }).pipe(Effect.provide(makeTestLayer())),
    { timeout: 60_000 },
  );

  it.effect(
    "breaks a listener that outlived the call on the last attempt and runs the summary gate",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        const session = yield* seedListenedCall("fin-b");
        const lease = yield* callListenerLease("fin-b");

        yield* Effect.scoped(
          lease.lock.pipe(
            Effect.zipRight(
              FinalizeCall.run(
                { callId: "fin-b", attempt: FINALIZE_CALL_MAX_ATTEMPT },
                Option.none(),
              ),
            ),
          ),
        );

        expect(yield* lease.isLocked).toBe(false);
        expect(yield* sessionEnd(session.id)).toEqual({
          endedAt: expect.any(Date),
          endReason: "finalize_timeout",
        });
        expect(yield* scheduling.getScheduled).toEqual([
          {
            kind: "summarize",
            options: { callId: "fin-b", transcriptVersion: 1, processingAttempt: 0 },
          },
        ]);
      }).pipe(Effect.provide(makeTestLayer())),
    { timeout: 60_000 },
  );

  it.effect(
    "closes a session a crashed listener left open and skips a call with nothing heard",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedCall({ callId: "fin-c", transcriptVersion: 1 });

        const session = yield* seedListenSession({ callId: "fin-c", startedAt: LISTENED_FROM });

        yield* FinalizeCall.run({ callId: "fin-c", attempt: 0 }, Option.none());

        expect(yield* sessionEnd(session.id)).toMatchObject({ endReason: "finalize_timeout" });
        expect(yield* scheduling.getScheduled).toEqual([]);
        expect(
          yield* db.call.findUniqueOrThrow({
            where: { id: "fin-c" },
            select: { processingStatus: true },
          }),
        ).toEqual({ processingStatus: "skipped" });
      }).pipe(Effect.provide(makeTestLayer())),
    { timeout: 60_000 },
  );
  it.effect(
    "hands a call with a room buffer to the speaker refine pass before the summary",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedListenedCall("fin-d");
        yield* redis.stream.xadd({
          key: callLiveBufferKey("fin-d"),
          fields: {
            trackSid: "TR_room",
            deviceParticipantId: "fin-d-member",
            chunk: "0",
            startMs: "0",
            endMs: "60000",
            objectKey: "voice/buffers/fin-d/TR_room/0.pcm",
          },
        });
        yield* FinalizeCall.run({ callId: "fin-d", attempt: 0 }, Option.none()).pipe(
          Effect.withConfigProvider(
            ConfigProvider.fromMap(
              new Map([
                ["VOICE_SERVICE_URL", "https://voice.test"],
                ["VOICE_SERVICE_TOKEN", "voice-token"],
                ["VOICE_SERVICE_PROXY_KEY", "wk-voice"],
                ["VOICE_SERVICE_PROXY_SECRET", "ws-voice"],
              ]),
            ),
          ),
        );

        expect(yield* scheduling.getScheduled).toEqual([
          { kind: "refineSpeakers", options: { callId: "fin-d", processingAttempt: 0 } },
        ]);
      }).pipe(Effect.provide(makeTestLayer())),
    { timeout: 60_000 },
  );

  it.effect(
    "deletes the room buffer when voice identity is off and still runs the summary gate",
    () => {
      const deletedKeys: string[] = [];

      return Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedListenedCall("fin-e");
        yield* redis.stream.xadd({
          key: callLiveBufferKey("fin-e"),
          fields: {
            trackSid: "TR_room",
            deviceParticipantId: "fin-e-member",
            chunk: "0",
            startMs: "0",
            endMs: "60000",
            objectKey: "voice/buffers/fin-e/TR_room/0.pcm",
          },
        });
        yield* FinalizeCall.run({ callId: "fin-e", attempt: 0 }, Option.none()).pipe(
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["VOICE_IDENTITY_ENABLED", "false"]])).pipe(
              ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
            ),
          ),
        );

        expect(deletedKeys).toEqual([
          "voice/refine/fin-e/TR_room.wav",
          "voice/buffers/fin-e/TR_room/0.pcm",
        ]);
        expect(yield* redis.stream.xlen(callLiveBufferKey("fin-e"))).toBe(0);
        expect(yield* scheduling.getScheduled).toEqual([
          {
            kind: "summarize",
            options: { callId: "fin-e", transcriptVersion: 1, processingAttempt: 0 },
          },
        ]);
      }).pipe(Effect.provide(makeTestLayer(deletedKeys)));
    },
    { timeout: 60_000 },
  );
});
