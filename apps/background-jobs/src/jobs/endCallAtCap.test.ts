import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CALL_CAP_WARNING_MS, CALL_MAX_DURATION_MS } from "@reintersect/effect/calls";
import { LiveKit } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { CallSideEffectsLive } from "#calls/sideEffects";
import { EndCallAtCap } from "#jobs/endCallAtCap";
import { CallSchedulingTest } from "#testFixtures/callScheduling";

const STARTED_AT_MS = Date.parse("2026-09-22T10:00:00.000Z");

const makeLiveKit = () => {
  const sent: unknown[] = [];
  const deleted: string[] = [];

  const layer = Layer.succeed(LiveKit, {
    sendData: (options: unknown) => Effect.sync(() => void sent.push(options)),
    deleteRoom: (room: string) => Effect.sync(() => void deleted.push(room)),
  } as unknown as LiveKit);

  return { sent, deleted, layer };
};

const testLayer = (liveKit: ReturnType<typeof makeLiveKit>) =>
  Layer.mergeAll(CallSideEffectsLive, liveKit.layer, AnalyticsTestLayer).pipe(
    Layer.provideMerge(CallTestLayer),
  );

const seedLiveCall = Effect.fn("test.seedLiveCall")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, status: "live", processingStatus: "pending" });
  yield* db.call.update({
    where: { id: callId },
    data: { startedAt: new Date(STARTED_AT_MS), endedAt: null, durationSeconds: null },
  });
});

const callRow = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.findUniqueOrThrow({
      where: { id: callId },
      select: { status: true, endReason: true, endedById: true, processingStatus: true },
    }),
  );

describe("EndCallAtCap", () => {
  it.effect(
    "ignores a cap scheduled for an earlier start of the call",
    () => {
      const liveKit = makeLiveKit();

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedLiveCall("cap-stale");
        yield* TestClock.setTime(STARTED_AT_MS + CALL_MAX_DURATION_MS);

        yield* EndCallAtCap.run(
          { callId: "cap-stale", startedAtMs: STARTED_AT_MS - 1000, phase: "end" },
          Option.none(),
        );
        yield* EndCallAtCap.run(
          { callId: "cap-stale", startedAtMs: STARTED_AT_MS - 1000, phase: "warn" },
          Option.none(),
        );

        expect(yield* callRow("cap-stale")).toMatchObject({ status: "live", endReason: null });
        expect(liveKit.sent).toEqual([]);
        expect(yield* scheduling.getScheduled).toEqual([]);
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "warns the room and schedules the end phase",
    () => {
      const liveKit = makeLiveKit();

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedLiveCall("cap-warn");

        yield* EndCallAtCap.run(
          { callId: "cap-warn", startedAtMs: STARTED_AT_MS, phase: "warn" },
          Option.none(),
        );

        expect(liveKit.sent).toEqual([
          {
            room: "call_cap-warn",
            topic: "call.system",
            payload: { kind: "capWarning", minutes: 10 },
          },
        ]);
        expect(yield* scheduling.getScheduled).toEqual([
          {
            kind: "capEnd",
            options: {
              callId: "cap-warn",
              startedAtMs: STARTED_AT_MS,
              phase: "end",
              delayMs: CALL_CAP_WARNING_MS,
            },
          },
        ]);
        expect(yield* callRow("cap-warn")).toMatchObject({ status: "live" });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "ends the call at the cap and hands it to processing",
    () => {
      const liveKit = makeLiveKit();

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedLiveCall("cap-end");
        yield* TestClock.setTime(STARTED_AT_MS + CALL_MAX_DURATION_MS);

        yield* EndCallAtCap.run(
          { callId: "cap-end", startedAtMs: STARTED_AT_MS, phase: "end" },
          Option.none(),
        );

        expect(yield* callRow("cap-end")).toEqual({
          status: "ended",
          endReason: "maxDuration",
          endedById: null,
          processingStatus: "transcribing",
        });
        expect(liveKit.deleted).toEqual(["call_cap-end"]);
        expect(yield* scheduling.getScheduled).toEqual([
          { kind: "removeCallNotifications", options: { callId: "cap-end" } },
          {
            kind: "finalize",
            options: { callId: "cap-end", attempt: 0, processingAttempt: 0, delayMs: 120_000 },
          },
        ]);
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );
});
