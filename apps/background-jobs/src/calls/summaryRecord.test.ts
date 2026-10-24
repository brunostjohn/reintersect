import type { CallSummary } from "@reintersect/calls";
import type { ScheduleCallTranscriptSyncOptions } from "#services/searchSync";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { BRUNO_USER_ID, PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer } from "effect";
import { beforeEach } from "vitest";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { NotificationsTestLayer } from "#testFixtures/notifications";
import { seedCall } from "./callTestFixtures";
import { recordCallSummary } from "./summaryRecord";

const CALL_ID = "call-summary-record";
const TRANSCRIPT_VERSION = 0;

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Search rewrite ships on 30 September",
  overview: { text: "The circle settled the search rewrite ship date.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Ship date",
      purpose: "decide",
      items: [
        {
          _tag: "agreement",
          text: "The search rewrite ships on 30 September 2026.",
          cites: ["s1"],
        },
      ],
    },
  ],
};

const scheduled: string[] = [];
const transcriptSyncs: ScheduleCallTranscriptSyncOptions[] = [];

const StubsLayer = Layer.mergeAll(
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    scheduleCallTranscriptSync: (options) =>
      Effect.sync(() => {
        transcriptSyncs.push({ ...options });
      }),
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleCallExtraction: ({ callId, transcriptVersion }) =>
      Effect.sync(() => {
        scheduled.push(`extract:${callId}:${transcriptVersion}`);
      }),
    scheduleCallMirror: ({ callId, transcriptVersion }) =>
      Effect.sync(() => {
        scheduled.push(`mirror:${callId}:${transcriptVersion}`);
      }),
  }),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  CallSchedulingTestLayer,
  NotificationsTestLayer,
  StubsLayer,
);

const record = (transcriptVersion: number) =>
  recordCallSummary({
    callId: CALL_ID,
    organizationId: REINTERSECT_ORG_ID,
    teamId: ALL_HANDS_TEAM_ID,
    creator: { id: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID },
    summary: SUMMARY,
    chunked: false,
    model: "test-summary-model",
    summaryAt: Date.parse("2026-09-22T10:20:00.000Z"),
    transcript: {
      transcriptVersion,
      timelineOriginMs: Date.parse("2026-09-22T10:00:00.000Z"),
      segmentCount: 1,
      degraded: false,
    },
    durationSeconds: 600,
    external: false,
  });

beforeEach(() => {
  scheduled.length = 0;
  transcriptSyncs.length = 0;
});

describe("recordCallSummary", () => {
  it.effect(
    "hands the summary to the memory mirror and the transcript sync",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* record(TRANSCRIPT_VERSION);

        const call = yield* db.call.findUniqueOrThrow({
          where: { id: CALL_ID },
          select: { processingStatus: true, summaryTranscriptVersion: true },
        });

        expect(call).toEqual({
          processingStatus: "ready",
          summaryTranscriptVersion: TRANSCRIPT_VERSION,
        });
        expect(scheduled).toEqual([`mirror:${CALL_ID}:${TRANSCRIPT_VERSION}`]);
        expect(transcriptSyncs).toEqual([
          { callId: CALL_ID, transcriptVersion: TRANSCRIPT_VERSION },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a shared public recap once the summary is stored",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* db.call.update({
          where: { id: CALL_ID },
          data: { recapShareToken: "S".repeat(43) },
        });
        yield* record(TRANSCRIPT_VERSION);

        expect(yield* scheduling.getScheduled).toEqual([
          { kind: "publicRecapRevalidation", options: { callIds: [CALL_ID], delayMs: 0 } },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "still syncs the transcript while memory is turned off",
    () =>
      Effect.gen(function* () {
        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* record(TRANSCRIPT_VERSION).pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
        );

        expect(scheduled).toEqual([]);
        expect(transcriptSyncs).toEqual([
          { callId: CALL_ID, transcriptVersion: TRANSCRIPT_VERSION },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules nothing for a superseded transcript",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* record(TRANSCRIPT_VERSION + 1);

        expect(scheduled).toEqual([]);
        expect(transcriptSyncs).toEqual([]);
        expect(yield* scheduling.getScheduled).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
