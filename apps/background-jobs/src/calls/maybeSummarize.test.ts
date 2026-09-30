import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Order } from "effect";
import { callListenerLease } from "#calls/live/lease";
import { CallSchedulingTest } from "#testFixtures/callScheduling";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "./callTestFixtures";
import { maybeSummarizeCall } from "./maybeSummarize";

const CALL_STARTED_AT = new Date("2026-09-22T10:00:00.000Z");
const CALL_ENDED_AT = new Date("2026-09-22T10:10:00.000Z");
const MINUTE_MS = 60_000;

const callState = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.findUniqueOrThrow({
      where: { id: callId },
      select: { processingStatus: true, degraded: true, degradedGapMinutes: true },
    }),
  );

interface SeedHeardCallOptions {
  readonly callId: string;
  readonly listenedFrom?: Date;
}

const seedHeardCall = Effect.fn("test.seedHeardCall")(function* ({
  callId,
  listenedFrom = CALL_STARTED_AT,
}: SeedHeardCallOptions) {
  yield* seedCall({ callId, transcriptVersion: 1 });

  const session = yield* seedListenSession({
    callId,
    startedAt: listenedFrom,
    endedAt: CALL_ENDED_AT,
  });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: `${callId}-member`,
    trackSid: `TR_${callId}`,
    lines: [{ startMs: 5000, endMs: 9000, text: "Let's ship the search rewrite on Friday." }],
  });
});

describe("maybeSummarizeCall", () => {
  it.effect(
    "waits while the call is live or the room is still being listened to",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedCall({ callId: "gate-live", status: "live" });
        yield* seedHeardCall({ callId: "gate-listening" });

        const lease = yield* callListenerLease("gate-listening");

        expect(yield* maybeSummarizeCall({ callId: "gate-live" })).toBe("waiting");
        expect(
          yield* Effect.scoped(
            lease.lock.pipe(Effect.zipRight(maybeSummarizeCall({ callId: "gate-listening" }))),
          ),
        ).toBe("waiting");
        expect(yield* scheduling.getScheduled).toEqual([]);
        expect(yield* callState("gate-listening")).toMatchObject({
          processingStatus: "transcribing",
        });
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "claims once and schedules summarize-call keyed by the transcript version",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedHeardCall({ callId: "gate-ready" });

        const outcomes = yield* Effect.all(
          [
            maybeSummarizeCall({ callId: "gate-ready" }),
            maybeSummarizeCall({ callId: "gate-ready" }),
          ],
          { concurrency: "unbounded" },
        );

        expect(Array.sort(outcomes, Order.string)).toEqual(["claimed", "lost"]);
        expect(yield* callState("gate-ready")).toEqual({
          processingStatus: "summarizing",
          degraded: false,
          degradedGapMinutes: null,
        });
        expect(yield* scheduling.getScheduled).toEqual([
          {
            kind: "summarize",
            options: { callId: "gate-ready", transcriptVersion: 1, processingAttempt: 0 },
          },
        ]);
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a shared public recap when processing moves on",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedHeardCall({ callId: "gate-shared" });
        yield* seedCall({ callId: "gate-shared-empty" });
        yield* seedCall({ callId: "gate-private-empty" });
        yield* db.call.update({
          where: { id: "gate-shared" },
          data: { recapShareToken: "S".repeat(43) },
        });
        yield* db.call.update({
          where: { id: "gate-shared-empty" },
          data: { recapShareToken: "E".repeat(43) },
        });

        yield* maybeSummarizeCall({ callId: "gate-shared" });
        yield* maybeSummarizeCall({ callId: "gate-shared-empty" });
        yield* maybeSummarizeCall({ callId: "gate-private-empty" });

        const refreshed = (yield* scheduling.getScheduled).filter(
          ({ kind }) => kind === "publicRecapRevalidation",
        );

        expect(refreshed.map(({ options }) => options)).toEqual([
          { callIds: ["gate-shared"], delayMs: 0 },
          { callIds: ["gate-shared-empty"], delayMs: 0 },
        ]);
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks the call degraded when the room missed part of it",
    () =>
      Effect.gen(function* () {
        yield* seedHeardCall({
          callId: "gate-gap",
          listenedFrom: new Date(CALL_STARTED_AT.getTime() + 4 * MINUTE_MS),
        });

        expect(yield* maybeSummarizeCall({ callId: "gate-gap" })).toBe("claimed");
        expect(yield* callState("gate-gap")).toEqual({
          processingStatus: "summarizing",
          degraded: true,
          degradedGapMinutes: 4,
        });
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a call the room never heard and reports the missing listener",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const scheduling = yield* CallSchedulingTest;

        yield* seedCall({ callId: "gate-unheard" });

        expect(yield* maybeSummarizeCall({ callId: "gate-unheard" })).toBe("skipped");
        expect(yield* maybeSummarizeCall({ callId: "gate-unheard" })).toBe("skipped");
        expect(yield* callState("gate-unheard")).toEqual({
          processingStatus: "skipped",
          degraded: true,
          degradedGapMinutes: null,
        });
        expect(yield* scheduling.getScheduled).toEqual([]);

        const failures = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "call_transcript_failed",
        );

        expect(failures).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ call_id: "gate-unheard", category: "listener" }),
          }),
        ]);
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a call the room heard in silence without calling it degraded",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* seedCall({ callId: "gate-silent", transcriptVersion: 1 });
        yield* seedListenSession({
          callId: "gate-silent",
          startedAt: CALL_STARTED_AT,
          endedAt: CALL_ENDED_AT,
        });

        expect(yield* maybeSummarizeCall({ callId: "gate-silent" })).toBe("skipped");
        expect(yield* callState("gate-silent")).toEqual({
          processingStatus: "skipped",
          degraded: false,
          degradedGapMinutes: null,
        });
        expect(
          Array.filter(
            yield* posthog.getCapturedEvents,
            ({ event }) => event === "call_transcript_failed",
          ),
        ).toEqual([]);
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keys a retried summary by the processing attempt so a failed job id is not reused",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedHeardCall({ callId: "gate-retry" });
        yield* db.call.update({ where: { id: "gate-retry" }, data: { processingAttempt: 1 } });

        expect(yield* maybeSummarizeCall({ callId: "gate-retry" })).toBe("claimed");
        expect(yield* scheduling.getScheduled).toEqual([
          {
            kind: "summarize",
            options: { callId: "gate-retry", transcriptVersion: 1, processingAttempt: 1 },
          },
        ]);
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );
});
