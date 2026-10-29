import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Schema } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { promiseTurnSeq } from "#calls/reattribute";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { ReattributeVoiceSessionPayload } from "#jobDefinitions/reattributeVoiceSession";
import { StoryScheduling } from "#stories/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { reattributeVoiceSession } from "./reattributeVoiceSession";

const TestLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies,
  StructuringSchedulingLive,
  DmExtrasSchedulingLive,
  StoryScheduling.DefaultWithoutDependencies,
).pipe(
  Layer.provideMerge(Layer.mergeAll(CallTestLayer, MeilisearchTestLayer, BackgroundJobsTestLayer)),
);

const scheduledJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs);

const seedRelabeledCall = Effect.fn("test.seedRelabeledCall")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, transcriptVersion: 1 });
  yield* db.call.update({
    where: { id: callId },
    data: { summaryTranscriptVersion: 1, speakerRevision: 1 },
  });

  const voice = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:0`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex: 0,
      voiceResolution: "labeled",
      memberId: FABIA_MEMBER_ID,
    },
    select: { id: true },
  });
  const session = yield* seedListenSession({
    callId,
    startedAt: new Date("2026-09-22T10:00:00.000Z"),
  });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: voice.id,
    trackSid: "TR_room",
    lines: [{ startMs: 1000, endMs: 4000, text: "I'll send the deck by Friday." }],
  });

  return yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
      text: "Send the deck by Friday",
      source: "call",
      sourceKey: `call:${callId}:0:0`,
      callId,
      confidence: 0.9,
      extractorVersion: "test",
    },
    select: { id: true },
  });
});

describe("reattribute-voice-session", () => {
  it.effect("re-runs a call's memory, promises and search with keys for the new revision", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const promise = yield* seedRelabeledCall("voice-call");

      yield* reattributeVoiceSession({ kind: "call", id: "voice-call", speakerRevision: 1 });

      const jobs = yield* scheduledJobs;

      expect(Array.map(jobs, ({ jobId, idempotencyKey }) => ({ jobId, idempotencyKey }))).toEqual(
        expect.arrayContaining([
          {
            jobId: "mirror-call-memory",
            idempotencyKey: "memory-call-mirror-voice-call-v1:speakers-1",
          },
          { jobId: "extract-call-memories", idempotencyKey: "memories:voice-call:1:speakers-1" },
          { jobId: "extract-call-promises", idempotencyKey: "voice-call-1-speakers-1" },
        ]),
      );
      expect(yield* db.memberPromise.count({ where: { id: promise.id } })).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips a revision a newer label already superseded", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const promise = yield* seedRelabeledCall("voice-call-old");

      yield* db.call.update({ where: { id: "voice-call-old" }, data: { speakerRevision: 2 } });
      yield* reattributeVoiceSession({ kind: "call", id: "voice-call-old", speakerRevision: 1 });

      expect(yield* scheduledJobs).toEqual([]);
      expect(yield* db.memberPromise.count({ where: { id: promise.id } })).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips a session that was deleted", () =>
    Effect.gen(function* () {
      const exit = yield* reattributeVoiceSession({
        kind: "memo",
        id: "missing-memo",
        speakerRevision: 3,
      }).pipe(Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(yield* scheduledJobs).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it("reads the turn a call promise came from", () => {
    expect(promiseTurnSeq("call:voice-call:12:0")).toEqual(expect.objectContaining({ value: 12 }));
    expect(promiseTurnSeq("dm:message:0")._tag).toBe("None");
  });

  it("rejects an unknown session kind", () => {
    const decoded = Schema.decodeUnknownEither(ReattributeVoiceSessionPayload)({
      kind: "room",
      id: "voice-call",
      speakerRevision: 1,
    });

    expect(decoded._tag).toBe("Left");
  });
});
