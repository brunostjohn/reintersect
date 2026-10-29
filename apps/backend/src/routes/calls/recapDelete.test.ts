import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import {
  evidenceKeys,
  FailingStorySchedulerLive,
  purgedEvidence,
} from "#mutations/server/stories/testFixtures";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { deleteCallRecap } from "./recapDelete";

const BRUNO_AUTH = {
  member: {
    id: BRUNO_MEMBER_ID,
    role: "owner",
    userId: BRUNO_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  user: { id: BRUNO_USER_ID, email: "bruno@example.com", firstName: "Bruno", lastName: null },
  session: { userId: BRUNO_USER_ID },
};

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

const seedRecordedCall = Effect.fn("test.seedRecordedCall")(function* (
  status: "live" | "ended" = "ended",
) {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({ callId, status, startedAt: new Date(0) });
  const speaker = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${FABIA_MEMBER_ID}`,
      memberId: FABIA_MEMBER_ID,
    },
  });
  const session = yield* db.callListenSession.create({
    data: { callId, runId: createId(), startedAt: new Date(0) },
  });
  const message = yield* db.callChatMessage.create({
    data: { callId, participantId: speaker.id, body: JSON.stringify({ type: "doc" }) },
  });

  yield* db.callChatReaction.create({
    data: { callId, messageId: message.id, participantId: speaker.id, emoji: "🎉" },
  });
  yield* db.callTranscriptSegment.create({
    data: {
      callId,
      transcriptVersion: 0,
      seq: 0,
      participantId: speaker.id,
      listenSessionId: session.id,
      trackSid: "TR_fabia",
      startMs: 0,
      endMs: 1000,
      text: "The launch moves to Thursday.",
      wordCount: 5,
    },
  });
  yield* db.callLiveItem.create({
    data: {
      id: `${callId}_action_0`,
      callId,
      kind: "action",
      text: "Move the launch to Thursday",
      quote: "The launch moves to Thursday.",
      speakerParticipantId: speaker.id,
      ownerParticipantId: speaker.id,
      transcriptVersion: 0,
      segmentSeq: 0,
      atMs: 0,
    },
  });
  yield* db.callInvite.create({
    data: {
      callId,
      email: "greta@example.com",
      invitedById: BRUNO_MEMBER_ID,
      recapTokenHash: createId(),
      recapExpiresAt: new Date(86_400_000),
    },
  });
  yield* db.call.update({
    where: { id: callId },
    data: {
      processingStatus: "ready",
      summaryAt: new Date(60_000),
      summaryTranscriptVersion: 0,
      recapShareToken: createId(),
      recapSharedAt: new Date(60_000),
    },
  });

  return call;
});

describe("deleteCallRecap", () => {
  it.effect("erases the transcript, chat and links, keeps the call and queues the purge", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const call = yield* seedRecordedCall();
      const first = yield* deleteCallRecap({ auth: BRUNO_AUTH, callId: call.id });
      const again = yield* deleteCallRecap({ auth: BRUNO_AUTH, callId: call.id });
      const stored = yield* db.call.findUniqueOrThrow({
        where: { id: call.id },
        include: { invites: true },
      });
      const where = { where: { callId: call.id } };

      expect(again).toStrictEqual(first);
      expect(stored).toMatchObject({
        status: "ended",
        durationSeconds: call.durationSeconds,
        summaryAt: null,
        summaryTranscriptVersion: null,
        processingStatus: "skipped",
        recapShareToken: null,
        recapDeletedById: BRUNO_MEMBER_ID,
        invites: [{ recapTokenHash: null, recapExpiresAt: null }],
      });
      expect(stored.recapDeletedAt?.getTime()).toBe(first.recapDeletedAt);
      expect(yield* db.callTranscriptSegment.count(where)).toBe(0);
      expect(yield* db.callLiveItem.count(where)).toBe(0);
      expect(yield* db.callChatMessage.count(where)).toBe(0);
      expect(yield* db.callChatReaction.count(where)).toBe(0);
      expect(yield* db.callParticipant.count(where)).toBe(1);
      expect(
        (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "purge-call-recap"),
      ).toMatchObject([{ payload: { callId: call.id } }, { payload: { callId: call.id } }]);
      expect(
        (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "cancel-activity-requests"),
      ).toMatchObject([
        { payload: { requestIdentity: `call:${call.id}:recap` } },
        { payload: { requestIdentity: `call:${call.id}:recap` } },
      ]);
      expect(
        (yield* posthog.getCapturedEvents).filter(
          ({ event, properties }) =>
            event === "call_recap_deleted" && properties?.call_id === call.id,
        ),
      ).toHaveLength(1);
    }).pipe(provideCalls),
  );

  it.effect("refuses anyone but the organiser or a circle admin", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const call = yield* seedRecordedCall();
      const error = yield* deleteCallRecap({ auth: FABIA_AUTH, callId: call.id }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", reason: "notAllowed" });
      expect(yield* db.callTranscriptSegment.count({ where: { callId: call.id } })).toBe(1);
    }).pipe(provideCalls),
  );

  it.effect("leaves a call that hasn't ended alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const call = yield* seedRecordedCall("live");
      const error = yield* deleteCallRecap({ auth: BRUNO_AUTH, callId: call.id }).pipe(Effect.flip);
      const stored = yield* db.call.findUniqueOrThrow({ where: { id: call.id } });

      expect(error).toMatchObject({ _tag: "CallRecapNotDeletableError", callId: call.id });
      expect(stored.recapDeletedAt).toBeNull();
      expect(yield* db.callChatMessage.count({ where: { callId: call.id } })).toBe(1);
      expect(yield* db.callLiveItem.count({ where: { callId: call.id } })).toBe(1);
    }).pipe(provideCalls),
  );
});

describe("deleteCallRecap story evidence purge", () => {
  it.effect("queues a purge of every story citation of the call once the erase commits", () =>
    Effect.gen(function* () {
      const call = yield* seedRecordedCall();

      yield* deleteCallRecap({ auth: BRUNO_AUTH, callId: call.id });

      expect(yield* purgedEvidence).toStrictEqual(evidenceKeys([["call", call.id]]));
    }).pipe(provideCalls),
  );

  it.effect("queues nothing when the recap can't be deleted", () =>
    Effect.gen(function* () {
      const refused = yield* seedRecordedCall();
      const live = yield* seedRecordedCall("live");

      yield* deleteCallRecap({ auth: FABIA_AUTH, callId: refused.id }).pipe(Effect.flip);
      yield* deleteCallRecap({ auth: BRUNO_AUTH, callId: live.id }).pipe(Effect.flip);

      expect(yield* purgedEvidence).toStrictEqual([]);
    }).pipe(provideCalls),
  );

  it.effect("still erases the recap when the story purge can't be scheduled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const call = yield* seedRecordedCall();
      const erased = yield* deleteCallRecap({ auth: BRUNO_AUTH, callId: call.id });

      expect(erased.recapDeletedAt).toBeTypeOf("number");
      expect(yield* db.callTranscriptSegment.count({ where: { callId: call.id } })).toBe(0);
      expect(yield* purgedEvidence).toStrictEqual([]);
    }).pipe(Effect.provide(FailingStorySchedulerLive), provideCalls),
  );
});
