import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { closeListenSession, openListenSession } from "@reintersect/effect/calls";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall, seedGuest } from "./callTestFixtures";

const STARTED_AT = new Date("2026-09-24T10:00:00.000Z");
const STARTED_AT_MS = STARTED_AT.getTime();

describe("openListenSession", () => {
  it.effect(
    "starts transcript version 1 on the call's start time and numbers segments from zero",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* seedCall({ callId, status: "live", startedAt: STARTED_AT });

        const opened = yield* openListenSession({
          callId,
          runId: `${callId}-run-1`,
          nowMs: STARTED_AT_MS + 5000,
        });
        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const session = yield* db.callListenSession.findUniqueOrThrow({
          where: { id: opened.sessionId },
        });

        expect(opened).toStrictEqual({
          sessionId: session.id,
          transcriptVersion: 1,
          timelineOriginMs: STARTED_AT_MS,
          nextSeq: 0,
        });
        expect(call).toMatchObject({
          transcriptVersion: 1,
          timelineOriginMs: BigInt(STARTED_AT_MS),
        });
        expect(session).toMatchObject({
          callId,
          runId: `${callId}-run-1`,
          startedAt: new Date(STARTED_AT_MS + 5000),
          endedAt: null,
          pausedMs: 0,
          segmentCount: 0,
        });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "resumes after the last persisted segment and keeps the first timeline origin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* seedCall({ callId, status: "live", startedAt: STARTED_AT });

        const first = yield* openListenSession({
          callId,
          runId: `${callId}-run-1`,
          nowMs: STARTED_AT_MS,
        });
        const guest = yield* seedGuest({ callId, present: true });

        yield* db.callTranscriptSegment.createMany({
          data: [0, 1].map((seq) => ({
            callId,
            transcriptVersion: first.transcriptVersion,
            seq,
            participantId: guest.id,
            listenSessionId: first.sessionId,
            trackSid: "TR_mic",
            startMs: seq * 2000,
            endMs: seq * 2000 + 1500,
            text: "Let's ship it on Friday.",
            wordCount: 5,
          })),
        });
        yield* db.call.update({
          where: { id: callId },
          data: { startedAt: new Date(STARTED_AT_MS + 60_000) },
        });

        const second = yield* openListenSession({
          callId,
          runId: `${callId}-run-2`,
          nowMs: STARTED_AT_MS + 90_000,
        });

        expect(second).toMatchObject({
          transcriptVersion: 1,
          timelineOriginMs: STARTED_AT_MS,
          nextSeq: 2,
        });
        expect(second.sessionId).not.toBe(first.sessionId);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});

describe("closeListenSession", () => {
  it.effect(
    "records the run's end once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();
        const runId = `${callId}-run-1`;

        yield* seedCall({ callId, status: "live", startedAt: STARTED_AT });

        const opened = yield* openListenSession({ callId, runId, nowMs: STARTED_AT_MS });
        const closed = yield* closeListenSession({
          runId,
          endReason: "room",
          pausedMs: 4000,
          segmentCount: 12,
          nowMs: STARTED_AT_MS + 600_000,
        });
        const closedAgain = yield* closeListenSession({
          runId,
          endReason: "finalize_timeout",
          pausedMs: 0,
          segmentCount: 0,
          nowMs: STARTED_AT_MS + 900_000,
        });
        const session = yield* db.callListenSession.findUniqueOrThrow({
          where: { id: opened.sessionId },
        });

        expect([closed, closedAgain]).toStrictEqual([true, false]);
        expect(session).toMatchObject({
          endedAt: new Date(STARTED_AT_MS + 600_000),
          endReason: "room",
          pausedMs: 4000,
          segmentCount: 12,
        });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});
