import type { CallDoItWire } from "#schema/callLive";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  appendDoIt,
  claimDoIt,
  publishDoIt,
  readDoIts,
  releaseDoIt,
  updateDoIt,
} from "#calls/doIt";
import { CALL_LIVE_DO_ITS_MAX, callLiveDoItsKey } from "#calls/liveKeys";
import { LiveKit } from "#services/livekit/index";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer } from "#testFixtures/redis";

const CALL_ID = "call_doit_1";

const RUNNING: CallDoItWire = {
  echoId: "echo_request_1",
  memberId: "member_bruno",
  name: "Bruno",
  conversationId: "conversation_1",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: new Date("2026-09-27T10:00:00.000Z"),
  finishedAt: null,
};

describe("Do it claims", () => {
  it.effect("lets the first tap win and the rest lose", () =>
    Effect.gen(function* () {
      const claim = { callId: CALL_ID, echoId: RUNNING.echoId };

      const results = yield* Effect.all(
        [
          claimDoIt({ ...claim, memberId: "member_bruno" }),
          claimDoIt({ ...claim, memberId: "member_fabia" }),
        ],
        { concurrency: "unbounded" },
      );

      expect(results.filter(Boolean)).toHaveLength(1);
      expect(yield* claimDoIt({ ...claim, echoId: "echo_request_2", memberId: "m" })).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("hands a claim back after a release", () =>
    Effect.gen(function* () {
      const claim = { callId: CALL_ID, echoId: RUNNING.echoId };

      yield* claimDoIt({ ...claim, memberId: "member_bruno" });
      yield* releaseDoIt(claim);

      expect(yield* claimDoIt({ ...claim, memberId: "member_fabia" })).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});

describe("Do it list", () => {
  it.effect("appends once per echo, updates in place, and keeps the newest entries", () =>
    Effect.gen(function* () {
      yield* appendDoIt({ callId: CALL_ID, doIt: RUNNING });
      yield* appendDoIt({ callId: CALL_ID, doIt: RUNNING });

      expect(yield* readDoIts(CALL_ID)).toStrictEqual([RUNNING]);

      const finishedAt = new Date("2026-09-27T10:01:00.000Z");
      const updated = yield* updateDoIt({
        callId: CALL_ID,
        echoId: RUNNING.echoId,
        update: (doIt) => ({ ...doIt, state: "done", summary: "Q2 was up 12%.", finishedAt }),
      });
      const missing = yield* updateDoIt({
        callId: CALL_ID,
        echoId: "echo_unknown",
        update: (doIt) => ({ ...doIt, state: "failed" }),
      });

      expect(Option.map(updated, ({ state }) => state)).toStrictEqual(Option.some("done"));
      expect(missing).toStrictEqual(Option.none());
      expect(yield* readDoIts(CALL_ID)).toStrictEqual([
        { ...RUNNING, state: "done", summary: "Q2 was up 12%.", finishedAt },
      ]);

      yield* Effect.forEach(
        Array.from({ length: CALL_LIVE_DO_ITS_MAX + 2 }, (_, index) => index),
        (index) => appendDoIt({ callId: CALL_ID, doIt: { ...RUNNING, echoId: `echo_${index}` } }),
        { discard: true },
      );

      const kept = yield* readDoIts(CALL_ID);

      expect(kept).toHaveLength(CALL_LIVE_DO_ITS_MAX);
      expect(kept.at(-1)?.echoId).toBe(`echo_${CALL_LIVE_DO_ITS_MAX + 1}`);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads an unreadable list as empty", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.set(callLiveDoItsKey(CALL_ID), "[{");

      expect(yield* readDoIts(CALL_ID)).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});

describe("publishDoIt", () => {
  it.effect("sends the state to the given member identities and skips an empty room", () => {
    const sendData = vi.fn(() => Effect.void);
    const liveKit = Layer.succeed(LiveKit, { sendData } as unknown as LiveKit);

    return Effect.gen(function* () {
      yield* publishDoIt({ roomName: "call_room", doIt: RUNNING, destinationIdentities: [] });
      yield* publishDoIt({
        roomName: "call_room",
        doIt: RUNNING,
        destinationIdentities: ["member:member_bruno"],
      });

      expect(sendData).toHaveBeenCalledTimes(1);
      expect(sendData).toHaveBeenCalledWith({
        room: "call_room",
        topic: "call.doit",
        payload: { ...RUNNING, startedAt: RUNNING.startedAt.toISOString() },
        destinationIdentities: ["member:member_bruno"],
      });
    }).pipe(Effect.provide(liveKit));
  });
});
