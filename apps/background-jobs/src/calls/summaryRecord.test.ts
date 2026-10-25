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
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Layer } from "effect";
import { beforeEach } from "vitest";
import { MEETING_UNOWNED_STEP_DELAY } from "#circleChat/proactive/meetingSteps";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { NotificationsTestLayer } from "#testFixtures/notifications";
import { seedCall } from "./callTestFixtures";
import { recordCallSummary, recordRefreshedCallSummary } from "./summaryRecord";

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
  BackgroundJobsTestLayer,
  StubsLayer,
);

const STEPS_SUMMARY: CallSummary = {
  ...SUMMARY,
  nextSteps: [
    { text: "Draft the pricing sheet", owner: "reintersect", due: null, cites: ["s1"] },
    { text: "Book the venue", owner: null, due: null, cites: ["s1"] },
  ],
};

const meetingStepJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === "follow-up-meeting-steps")),
);

const makeDirectCall = Effect.flatMap(PrismaService, (db) =>
  db.call.update({
    where: { id: CALL_ID },
    data: {
      teamId: null,
      postId: null,
      dmMemberAId: BRUNO_MEMBER_ID,
      dmMemberBId: FABIA_MEMBER_ID,
    },
  }),
);

interface RecordFixture {
  readonly summary?: CallSummary;
  readonly teamId?: string | null;
}

const record = (
  transcriptVersion: number,
  { summary = SUMMARY, teamId = ALL_HANDS_TEAM_ID }: RecordFixture = {},
) =>
  recordCallSummary({
    callId: CALL_ID,
    organizationId: REINTERSECT_ORG_ID,
    teamId,
    creator: { id: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID },
    summary,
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
    "follows up the steps the meeting gave Reintersect now and the unowned ones hours later",
    () =>
      Effect.gen(function* () {
        const jobs = yield* BackgroundJobsTest;

        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* record(TRANSCRIPT_VERSION, { summary: STEPS_SUMMARY });

        const followUps = Array.filter(
          yield* jobs.getScheduledJobs,
          ({ jobId }) => jobId === "follow-up-meeting-steps",
        );

        expect(followUps).toEqual([
          expect.objectContaining({
            payload: { callId: CALL_ID, stage: "reintersect" },
            idempotencyKey: `${CALL_ID}-reintersect-t${TRANSCRIPT_VERSION}`,
            options: expect.objectContaining({ delay: 0 }),
          }),
          expect.objectContaining({
            payload: { callId: CALL_ID, stage: "unowned" },
            idempotencyKey: `${CALL_ID}-unowned-t${TRANSCRIPT_VERSION}`,
            options: expect.objectContaining({
              delay: Duration.toMillis(MEETING_UNOWNED_STEP_DELAY),
            }),
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules no next step follow-ups when every step has a person",
    () =>
      Effect.gen(function* () {
        const jobs = yield* BackgroundJobsTest;

        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* record(TRANSCRIPT_VERSION, {
          summary: {
            ...SUMMARY,
            nextSteps: [{ text: "Book the venue", owner: "m1", due: null, cites: ["s1"] }],
          },
        });

        expect(
          Array.filter(
            yield* jobs.getScheduledJobs,
            ({ jobId }) => jobId === "follow-up-meeting-steps",
          ),
        ).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules no next step follow-ups for a call outside a circle",
    () =>
      Effect.gen(function* () {
        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* makeDirectCall;
        yield* record(TRANSCRIPT_VERSION, { summary: STEPS_SUMMARY, teamId: null });

        expect(yield* meetingStepJobs).toEqual([]);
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

const refresh = recordRefreshedCallSummary({
  callId: CALL_ID,
  speakerRevision: 0,
  transcriptVersion: TRANSCRIPT_VERSION,
  summary: STEPS_SUMMARY,
  model: "test-summary-model",
});

const seedSummarizedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedCall({ callId: CALL_ID, processingStatus: "ready" });
  yield* db.call.update({
    where: { id: CALL_ID },
    data: { summary: SUMMARY, summaryTranscriptVersion: TRANSCRIPT_VERSION },
  });
});

describe("recordRefreshedCallSummary", () => {
  it.effect(
    "follows up a circle meeting's next steps again under the speaker revision",
    () =>
      Effect.gen(function* () {
        yield* seedSummarizedCall;
        yield* refresh;

        expect(Array.map(yield* meetingStepJobs, ({ idempotencyKey }) => idempotencyKey)).toEqual([
          `${CALL_ID}-reintersect-t${TRANSCRIPT_VERSION}-s0`,
          `${CALL_ID}-unowned-t${TRANSCRIPT_VERSION}-s0`,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules no next step follow-ups for a refreshed call outside a circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSummarizedCall;
        yield* makeDirectCall;
        yield* refresh;

        expect(
          yield* db.call.findUniqueOrThrow({ where: { id: CALL_ID }, select: { summary: true } }),
        ).toEqual({ summary: STEPS_SUMMARY });
        expect(yield* meetingStepJobs).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
