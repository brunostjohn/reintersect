import type { VoiceMemoSummary } from "@reintersect/voice";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { structureVoiceMemoTopics } from "#circleChat/callTopics/memoTopics";
import { send } from "#circleChat/jobs/testFixtures";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { VOICE_MEMO_FILING_WAITS_MAX } from "#voiceMemos/schema";

const TRANSCRIBED_AT = Date.parse("2026-10-23T09:00:00.000Z");

const SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Launch moves to May",
  gist: "Launch moves to May and we hire a designer.",
  topics: [
    { title: "Launch date", summary: "The launch moves to May.", segmentSeqs: [0] },
    { title: "Design hire", summary: "Hire a senior designer.", segmentSeqs: [1] },
  ],
  items: [
    {
      kind: "agreement",
      text: "Launch in May",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 0,
    },
    {
      kind: "agreement",
      text: "Hire a senior designer",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 1,
    },
  ],
};

const targets = { filed: "", hiring: "" };

const searchLayer = Layer.succeed(
  DormantCardSearch,
  new DormantCardSearch({
    search: () =>
      Effect.sync(() => [
        { messageId: "topic-0", postId: targets.filed, score: 0.91 },
        { messageId: "topic-1", postId: targets.hiring, score: 0.9 },
      ]),
  }),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.mergeAll(CircleChatSchedulingLive, SearchSyncSchedulerLive).pipe(
    Layer.provideMerge(BackgroundJobsTestLayer),
  ),
  searchLayer,
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const seedFiledMemo = Effect.fn("test.seedFiledMemo")(function* (postId: string) {
  const db = yield* PrismaService;

  const commentId = yield* send({ text: "Voice memo", postId });
  const upload = yield* db.fileUpload.create({
    data: {
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${createId()}.webm`,
      status: "Uploaded",
      uploadLocation: "Comment",
      locationId: commentId,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
    },
    select: { id: true },
  });
  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 42_000,
      status: "ready",
      transcriptRevision: 1,
      transcribedAt: new Date(TRANSCRIBED_AT),
      summary: SUMMARY,
    },
    select: { id: true },
  });

  return memo.id;
});

const holdForFiling = Effect.fn("test.holdForFiling")(function* (memoId: string) {
  const db = yield* PrismaService;

  const { commentId } = yield* db.voiceMemo.findUniqueOrThrow({
    where: { id: memoId },
    select: { commentId: true },
  });

  yield* db.teamMessageBoardPostComment.update({
    where: { id: commentId ?? "" },
    data: { filing: "pending", postId: null },
  });
});

describe("structureVoiceMemoTopics", () => {
  it.effect(
    "files the other topics elsewhere, skips the memo's own conversation and flips agreements",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        targets.filed = yield* startChatConversation("when does the launch happen?");
        targets.hiring = yield* startChatConversation("do we hire a designer?");

        const memoId = yield* seedFiledMemo(targets.filed);
        const payload = { teamId: ALL_HANDS_TEAM_ID, memoId, transcriptRevision: 1 };

        const first = yield* structureVoiceMemoTopics(payload);
        const second = yield* structureVoiceMemoTopics(payload);

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { voiceMemoId: memoId, kind: "voiceMemoTopic" },
          select: { rootPostId: true, voiceMemoTopicIndex: true },
        });
        const jobs = yield* scheduled.getScheduledJobs;

        expect(first).toEqual({ topics: 1, created: 0 });
        expect(second).toEqual({ topics: 1, created: 0 });
        expect(events).toEqual([{ rootPostId: targets.hiring, voiceMemoTopicIndex: 1 }]);
        expect(
          jobs
            .filter(({ jobId }) => jobId === "apply-conversation-status-event")
            .map(({ idempotencyKey }) => idempotencyKey),
        ).toEqual(
          expect.arrayContaining([
            `${targets.hiring}-memo-${memoId}-r1-1`,
            `${targets.filed}-memo-${memoId}-r1-0`,
          ]),
        );
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "waits while the memo is still being filed, then fans every topic out",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        targets.filed = yield* startChatConversation("when does the launch happen?");
        targets.hiring = yield* startChatConversation("do we hire a designer?");

        const memoId = yield* seedFiledMemo(targets.filed);
        const payload = { teamId: ALL_HANDS_TEAM_ID, memoId, transcriptRevision: 1 };

        yield* holdForFiling(memoId);

        const waiting = yield* structureVoiceMemoTopics(payload);
        const jobs = yield* scheduled.getScheduledJobs;
        const eventsWhileWaiting = yield* db.teamMessageBoardPostEvent.count({
          where: { voiceMemoId: memoId, kind: "voiceMemoTopic" },
        });
        const exhausted = yield* structureVoiceMemoTopics({
          ...payload,
          filingWaits: VOICE_MEMO_FILING_WAITS_MAX,
        });
        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { voiceMemoId: memoId, kind: "voiceMemoTopic" },
          orderBy: { voiceMemoTopicIndex: "asc" },
          select: { rootPostId: true, voiceMemoTopicIndex: true },
        });

        expect(waiting).toEqual({ topics: 0, created: 0 });
        expect(eventsWhileWaiting).toBe(0);
        expect(
          jobs
            .filter(({ jobId }) => jobId === "structure-voice-memo-topics")
            .map(({ idempotencyKey }) => idempotencyKey),
        ).toEqual([`${memoId}-1-filing-1`]);
        expect(exhausted).toEqual({ topics: 2, created: 0 });
        expect(events).toEqual([
          { rootPostId: targets.filed, voiceMemoTopicIndex: 0 },
          { rootPostId: targets.hiring, voiceMemoTopicIndex: 1 },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "indexes the conversation a topic starts and files a later memo's topic into it by title",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        targets.filed = yield* startChatConversation("when does the launch happen?");
        targets.hiring = "";

        const firstMemo = yield* seedFiledMemo(targets.filed);
        const secondMemo = yield* seedFiledMemo(targets.filed);

        const first = yield* structureVoiceMemoTopics({
          teamId: ALL_HANDS_TEAM_ID,
          memoId: firstMemo,
          transcriptRevision: 1,
        });
        const second = yield* structureVoiceMemoTopics({
          teamId: ALL_HANDS_TEAM_ID,
          memoId: secondMemo,
          transcriptRevision: 1,
        });

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { voiceMemoId: { in: [firstMemo, secondMemo] }, kind: "voiceMemoTopic" },
          select: { rootPostId: true, voiceMemoTopicIndex: true },
        });
        const started = events[0]?.rootPostId;
        const jobs = yield* scheduled.getScheduledJobs;

        expect(first).toEqual({ topics: 1, created: 1 });
        expect(second).toEqual({ topics: 1, created: 0 });
        expect(events).toEqual([
          { rootPostId: started, voiceMemoTopicIndex: 1 },
          { rootPostId: started, voiceMemoTopicIndex: 1 },
        ]);
        expect(started).not.toBe(targets.filed);
        expect(
          jobs
            .filter(({ jobId }) => jobId === "sync-post-to-meilisearch")
            .map((job) => job.payload),
        ).toEqual([{ postId: started }]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing for a memo that is not transcribed at this revision",
    () =>
      Effect.gen(function* () {
        targets.filed = yield* startChatConversation("launch?");

        const memoId = yield* seedFiledMemo(targets.filed);

        expect(
          yield* structureVoiceMemoTopics({
            teamId: ALL_HANDS_TEAM_ID,
            memoId,
            transcriptRevision: 2,
          }),
        ).toEqual({ topics: 0, created: 0 });
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
