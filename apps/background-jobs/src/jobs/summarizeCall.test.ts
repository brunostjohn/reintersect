import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/zero/test";
import { Cause, Effect, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { SummarizeCall } from "#jobs/summarizeCall";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { CallSchedulingTest } from "#testFixtures/callScheduling";
import { NotificationsTest } from "#testFixtures/notifications";

const model = vi.hoisted(() => ({
  responses: [] as unknown[],
  prompts: [] as string[],
}));

vi.mock("#ai", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");
  const original = await importOriginal<typeof import("#ai")>();

  return {
    ...original,
    generateObject: ({ prompt }: { prompt: string }) =>
      EffectModule.suspend(() => {
        const value = model.responses[model.prompts.length];
        model.prompts.push(prompt);

        return EffectModule.succeed({
          value,
          usage: { inputTokens: 100, outputTokens: 20 },
          costUsd: 0.001,
        });
      }),
  };
});

const OpenRouterUnused = Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never);

const TEST_LAYER = Layer.mergeAll(
  CallTestLayer,
  AiObservabilityDisabled,
  OpenRouterUnused,
  CircleChatSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const TIMELINE_ORIGIN_MS = Date.parse("2026-09-22T10:00:00.000Z");

const validSummary = {
  topics: [
    {
      title: "Search rewrite",
      purpose: "decide",
      items: [{ kind: "agreement", text: "Ship the search rewrite on Thursday.", cites: ["s0"] }],
    },
  ],
  nextSteps: [{ text: "Write the release notes.", owner: "m1", due: null, cites: ["s1"] }],
  purposes: ["decide"],
  counterpart: { name: "Northwind" },
  headline: "Search rewrite ship date",
  overview: { text: "The team agreed to ship the search rewrite on Thursday.", cites: ["s0"] },
};

const invalidSummary = {
  ...validSummary,
  topics: [
    {
      title: "Search rewrite",
      purpose: "decide",
      items: [{ kind: "agreement", text: "Ship the search rewrite on Thursday.", cites: ["s99"] }],
    },
  ],
};

const callRow = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.findUniqueOrThrow({
      where: { id: callId },
      include: { transcriptSegments: { orderBy: [{ startMs: "asc" }, { seq: "asc" }] } },
    }),
  );

const seedTranscribedCall = Effect.fn("test.seedTranscribedCall")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, processingStatus: "summarizing", transcriptVersion: 1 });
  yield* db.call.update({
    where: { id: callId },
    data: {
      timelineOriginMs: BigInt(TIMELINE_ORIGIN_MS),
      degraded: true,
      degradedGapMinutes: 2,
    },
  });
  yield* db.callParticipant.update({
    where: { id: `${callId}-guest` },
    data: { guestEmail: "greta@northwind.com" },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: `${callId}-reply`,
      authorId: FABIA_MEMBER_ID,
      postId: `${callId}-post`,
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Our walk-away price is $12." }] },
        ],
      },
    },
  });

  const session = yield* seedListenSession({
    callId,
    startedAt: new Date(TIMELINE_ORIGIN_MS),
    endedAt: new Date(TIMELINE_ORIGIN_MS + 8 * 60_000),
  });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: `${callId}-member`,
    trackSid: `TR_${callId}`,
    lines: [
      { startMs: 1000, endMs: 3000, text: "We ship the search rewrite on Thursday." },
      { startMs: 8000, endMs: 10_000, text: "I will write the release notes by Friday." },
    ],
  });
});

const refreshedSummary = {
  ...validSummary,
  nextSteps: [{ text: "Write the release notes.", owner: "m2", due: null, cites: ["s1"] }],
};

const voiceId = (callId: string) => `${callId}-voice`;

const seedGuessedVoiceCall = Effect.fn("test.seedGuessedVoiceCall")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, processingStatus: "summarizing", transcriptVersion: 1 });
  yield* db.call.update({
    where: { id: callId },
    data: { timelineOriginMs: BigInt(TIMELINE_ORIGIN_MS), speakerRevision: 1 },
  });
  yield* db.callParticipant.create({
    data: {
      id: voiceId(callId),
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:0`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex: 0,
      voiceResolution: "auto",
      memberId: BRUNO_MEMBER_ID,
    },
  });

  const session = yield* seedListenSession({
    callId,
    startedAt: new Date(TIMELINE_ORIGIN_MS),
    endedAt: new Date(TIMELINE_ORIGIN_MS + 8 * 60_000),
  });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: voiceId(callId),
    trackSid: `TR_${callId}`,
    lines: [
      { startMs: 1000, endMs: 3000, text: "We ship the search rewrite on Thursday." },
      { startMs: 8000, endMs: 10_000, text: "I will write the release notes by Friday." },
    ],
  });
  yield* SummarizeCall.run({ callId }, Option.none());
});

interface RelabelVoiceOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly speakerRevision: number;
}

const relabelVoice = Effect.fn("test.relabelVoice")(function* ({
  callId,
  memberId,
  speakerRevision,
}: RelabelVoiceOptions) {
  const db = yield* PrismaService;

  yield* db.callParticipant.update({
    where: { id: voiceId(callId) },
    data: { memberId, voiceResolution: "labeled" },
  });
  yield* db.call.update({ where: { id: callId }, data: { speakerRevision } });
});

const runRefresh = (callId: string) =>
  SummarizeCall.run({ callId, mode: "refresh" }, Option.none());

const jobIds = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs).pipe(
  Effect.map((jobs) => jobs.map(({ jobId }) => jobId)),
);

describe("SummarizeCall", () => {
  beforeEach(() => {
    model.responses = [];
    model.prompts = [];
  });

  it.effect(
    "stores a validated summary of the persisted transcript",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        model.responses = [validSummary];
        yield* seedTranscribedCall("sum-ok");

        yield* SummarizeCall.run({ callId: "sum-ok" }, Option.none());

        const call = yield* callRow("sum-ok");

        expect(model.prompts).toHaveLength(1);
        expect(model.prompts[0]).toContain("Workspace: ");
        expect(model.prompts[0]).not.toContain("Search rewrite ship date");
        expect(model.prompts[0]).toContain("Date: 2026-09-22 (Tuesday)");
        expect(model.prompts[0]).toContain("g1: Greta Guest (guest, email domain northwind.com)");
        expect(model.prompts[0]).not.toContain("We need to agree the ship date");
        expect(model.prompts[0]).not.toContain("walk-away");
        expect(call.transcriptVersion).toBe(1);
        expect(call.transcriptSegments.map((segment) => segment.text)).toEqual([
          "We ship the search rewrite on Thursday.",
          "I will write the release notes by Friday.",
        ]);
        expect(call.processingStatus).toBe("ready");
        expect(call.summaryTranscriptVersion).toBe(1);
        expect(call.summary).toMatchObject({
          schemaVersion: 3,
          handles: { m1: ["sum-ok-member"], m2: ["sum-ok-fabia"], g1: ["sum-ok-guest"] },
          headline: "Search rewrite ship date",
          purposes: ["decide"],
          counterpart: { name: "Northwind" },
          topics: [{ items: [{ _tag: "agreement" }] }],
        });
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({
            id: "call-summary-ready",
            payload: { callId: "sum-ok" },
            idempotencyKey: "sum-ok:1",
          }),
        ]);
        expect(yield* posthog.getCapturedEvents).toContainEqual(
          expect.objectContaining({
            event: "call_summary_ready",
            properties: expect.objectContaining({
              call_id: "sum-ok",
              segment_count: 2,
              chunked: false,
              degraded: true,
              primary_purpose: "decide",
              topic_count: 1,
              external: true,
            }),
          }),
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks the call skipped when the room heard nothing",
    () =>
      Effect.gen(function* () {
        yield* seedCall({
          callId: "sum-empty",
          processingStatus: "summarizing",
          transcriptVersion: 1,
        });

        yield* SummarizeCall.run({ callId: "sum-empty" }, Option.none());

        const call = yield* callRow("sum-empty");

        expect(model.prompts).toEqual([]);
        expect(call.processingStatus).toBe("skipped");
        expect(call.transcriptSegments).toEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "runs one repair pass when the first summary fails validation",
    () =>
      Effect.gen(function* () {
        model.responses = [invalidSummary, validSummary];
        yield* seedTranscribedCall("sum-repair");

        yield* SummarizeCall.run({ callId: "sum-repair" }, Option.none());

        expect(model.prompts).toHaveLength(2);
        expect(model.prompts[1]).toContain("Your previous response failed validation");
        expect((yield* callRow("sum-repair")).processingStatus).toBe("ready");
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "fails the summary when the repair is still invalid",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;

        model.responses = [invalidSummary, invalidSummary];
        yield* seedTranscribedCall("sum-invalid");

        yield* SummarizeCall.run({ callId: "sum-invalid" }, Option.none());

        const call = yield* callRow("sum-invalid");

        expect(model.prompts).toHaveLength(2);
        expect(call.processingStatus).toBe("failed");
        expect(call.processingFailure).toBe("summary");
        expect(call.summary).toBeNull();
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a shared public recap when its summary is ready, skipped or failed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* CallSchedulingTest;

        const share = (callId: string, token: string) =>
          db.call.update({ where: { id: callId }, data: { recapShareToken: token } });

        model.responses = [validSummary, invalidSummary, invalidSummary];
        yield* seedTranscribedCall("sum-shared-ready");
        yield* share("sum-shared-ready", "R".repeat(43));
        yield* SummarizeCall.run({ callId: "sum-shared-ready" }, Option.none());

        yield* seedTranscribedCall("sum-shared-invalid");
        yield* share("sum-shared-invalid", "I".repeat(43));
        yield* SummarizeCall.run({ callId: "sum-shared-invalid" }, Option.none());

        yield* seedCall({ callId: "sum-shared-empty", processingStatus: "summarizing" });
        yield* share("sum-shared-empty", "E".repeat(43));
        yield* SummarizeCall.run({ callId: "sum-shared-empty" }, Option.none());

        yield* seedCall({ callId: "sum-private-empty", processingStatus: "summarizing" });
        yield* SummarizeCall.run({ callId: "sum-private-empty" }, Option.none());

        const refreshed = (yield* scheduling.getScheduled).filter(
          ({ kind }) => kind === "publicRecapRevalidation",
        );

        expect(refreshed.map(({ options }) => options)).toEqual([
          { callIds: ["sum-shared-ready"], delayMs: 0 },
          { callIds: ["sum-shared-invalid"], delayMs: 0 },
          { callIds: ["sum-shared-empty"], delayMs: 0 },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a call that is no longer claimed alone and records terminal job failures",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: "sum-ready", processingStatus: "ready" });
        yield* seedCall({ callId: "sum-final", processingStatus: "summarizing" });

        yield* SummarizeCall.run({ callId: "sum-ready" }, Option.none());
        yield* SummarizeCall.onFinalFailure?.(
          { callId: "sum-final" },
          Cause.die(new Error("unreadable")),
        ) ?? Effect.void;

        const calls = yield* db.call.findMany({
          where: { id: { in: ["sum-ready", "sum-final"] } },
          orderBy: { id: "asc" },
          select: { id: true, processingStatus: true, processingFailure: true },
        });

        expect(model.prompts).toEqual([]);
        expect(calls).toEqual([
          { id: "sum-final", processingStatus: "failed", processingFailure: "summary" },
          { id: "sum-ready", processingStatus: "ready", processingFailure: null },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes the summary for a voice relabeled from Bruno to Fabia without first-run effects",
    () =>
      Effect.gen(function* () {
        const notifications = yield* NotificationsTest;
        const scheduling = yield* CallSchedulingTest;

        const callId = "sum-refresh";

        model.responses = [validSummary, refreshedSummary];
        yield* seedGuessedVoiceCall(callId);

        const firstRun = yield* jobIds;
        const firstNotifications = (yield* notifications.getScheduledNotifications).length;

        expect((yield* callRow(callId)).summary).toMatchObject({
          handleCredits: { m1: [BRUNO_MEMBER_ID], m2: [FABIA_MEMBER_ID], g1: [`${callId}-guest`] },
        });
        expect(firstRun).toContain("structure-call-topics");

        yield* relabelVoice({ callId, memberId: FABIA_MEMBER_ID, speakerRevision: 2 });
        yield* runRefresh(callId);

        const call = yield* callRow(callId);

        expect(model.prompts).toHaveLength(2);
        expect(model.prompts[0]).toMatch(/Bruno St John \([^)]*\) \[s\d+\]: We ship/);
        expect(model.prompts[1]).toMatch(/Fabia Becaus \([^)]*\) \[s\d+\]: We ship/);
        expect(call.processingStatus).toBe("ready");
        expect(call.summary).toMatchObject({
          handleCredits: { m1: [BRUNO_MEMBER_ID], m2: [FABIA_MEMBER_ID], g1: [`${callId}-guest`] },
          nextSteps: [{ owner: "m2", text: "Write the release notes." }],
        });
        expect(call.summary?.handles?.m2).toEqual(
          expect.arrayContaining([`${callId}-fabia`, voiceId(callId)]),
        );
        expect((yield* jobIds).slice(firstRun.length)).toStrictEqual([
          "mirror-call-memory",
          "extract-call-memories",
          "extract-call-promises",
          "write-call-debrief",
        ]);
        expect(yield* notifications.getScheduledNotifications).toHaveLength(firstNotifications);
        expect(
          (yield* scheduling.getScheduled).filter(({ kind }) => kind === "recapEmail"),
        ).toEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "regenerates once for the latest of several relabels and again for a later change",
    () =>
      Effect.gen(function* () {
        const callId = "sum-refresh-batched";

        model.responses = [validSummary, refreshedSummary, validSummary];
        yield* seedGuessedVoiceCall(callId);
        yield* relabelVoice({ callId, memberId: FABIA_MEMBER_ID, speakerRevision: 2 });
        yield* relabelVoice({ callId, memberId: BRUNO_MEMBER_ID, speakerRevision: 3 });
        yield* relabelVoice({ callId, memberId: FABIA_MEMBER_ID, speakerRevision: 4 });

        yield* runRefresh(callId);
        yield* runRefresh(callId);

        expect(model.prompts).toHaveLength(2);
        expect((yield* callRow(callId)).summary).toMatchObject({
          nextSteps: [{ owner: "m2" }],
        });

        yield* relabelVoice({ callId, memberId: BRUNO_MEMBER_ID, speakerRevision: 5 });
        yield* runRefresh(callId);

        expect(model.prompts).toHaveLength(3);
        expect(model.prompts[2]).toMatch(/Bruno St John \([^)]*\) \[s\d+\]: We ship/);
        expect((yield* callRow(callId)).summary).toMatchObject({
          handleCredits: { m1: [BRUNO_MEMBER_ID], m2: [FABIA_MEMBER_ID] },
          nextSteps: [{ owner: "m1" }],
        });
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the earlier summary when a refresh fails for good",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = "sum-refresh-final";

        yield* seedCall({ callId, processingStatus: "ready" });
        yield* SummarizeCall.onFinalFailure?.(
          { callId, mode: "refresh" },
          Cause.die(new Error("unreadable")),
        ) ?? Effect.void;

        expect(
          yield* db.call.findUniqueOrThrow({
            where: { id: callId },
            select: { processingStatus: true, processingFailure: true },
          }),
        ).toStrictEqual({ processingStatus: "ready", processingFailure: null });
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );
});
