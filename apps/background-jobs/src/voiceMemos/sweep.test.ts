import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, TestClock } from "effect";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import {
  sweepPendingVoiceMemos,
  sweepVoiceMemoKey,
  VOICE_MEMO_ATTEMPTS_MAX,
  VOICE_MEMO_PENDING_GRACE,
  VOICE_MEMO_TRANSCRIBING_GRACE,
} from "./sweep.ts";

const TestLayer = DmExtrasSchedulingLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      StructuringSchedulingLive.pipe(
        Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
      ),
    ),
  ),
);

interface SeedMemoOptions {
  readonly status: "pending" | "transcribing" | "ready" | "failed";
  readonly attempt?: number;
}

const seedMemo = Effect.fn("test.seedVoiceMemo")(function* ({
  status,
  attempt = 0,
}: SeedMemoOptions) {
  const db = yield* PrismaService;

  const commentId = createId();
  const fileUploadId = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      filing: "pending",
      content: { type: "doc", content: [] },
    },
  });
  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 48_000,
      memberId: BRUNO_MEMBER_ID,
      bucket: "test",
      objectUrl: `https://files.example.com/${fileUploadId}.webm`,
      status: "Uploaded",
      commentId,
      teamId: ALL_HANDS_TEAM_ID,
    },
  });

  return yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 12_000,
      status,
      attempt,
    },
    select: { id: true, updatedAt: true },
  });
});

const transcribeJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === "transcribe-voice-memo")),
);

describe("sweepPendingVoiceMemos", () => {
  it.effect("re-enqueues memos stuck pending past the grace with a fresh key", () =>
    Effect.gen(function* () {
      const stuck = yield* seedMemo({ status: "pending", attempt: 2 });

      yield* seedMemo({ status: "ready" });
      yield* seedMemo({ status: "failed" });

      const nowMs = stuck.updatedAt.getTime() + Duration.toMillis(Duration.minutes(11));

      yield* TestClock.setTime(nowMs);
      yield* sweepPendingVoiceMemos;

      const jobs = yield* transcribeJobs;

      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        payload: { memoId: stuck.id },
        idempotencyKey: sweepVoiceMemoKey({ memoId: stuck.id, attempt: 2, nowMs }),
      });
      expect(jobs[0]?.idempotencyKey).not.toBe(`voice-memo:${stuck.id}:2`);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves memos that are still inside the grace", () =>
    Effect.gen(function* () {
      const fresh = yield* seedMemo({ status: "pending" });

      yield* TestClock.setTime(
        fresh.updatedAt.getTime() + Duration.toMillis(VOICE_MEMO_PENDING_GRACE) / 2,
      );
      yield* sweepPendingVoiceMemos;

      expect(yield* transcribeJobs).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("resumes a memo stuck transcribing past the grace under the next attempt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const stuck = yield* seedMemo({ status: "transcribing", attempt: 0 });
      const recent = yield* seedMemo({ status: "transcribing", attempt: 0 });

      yield* db.voiceMemo.update({
        where: { id: recent.id },
        data: {
          updatedAt: new Date(stuck.updatedAt.getTime() + Duration.toMillis(Duration.minutes(20))),
        },
      });
      yield* TestClock.setTime(
        stuck.updatedAt.getTime() + Duration.toMillis(VOICE_MEMO_TRANSCRIBING_GRACE) + 60_000,
      );
      yield* sweepPendingVoiceMemos;

      const jobs = yield* transcribeJobs;
      const memos = yield* db.voiceMemo.findMany({
        where: { id: { in: [stuck.id, recent.id] } },
        select: { id: true, status: true, attempt: true },
      });

      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        payload: { memoId: stuck.id },
        idempotencyKey: `voice-memo:${stuck.id}:1`,
      });
      expect(memos).toEqual(
        expect.arrayContaining([
          { id: stuck.id, status: "transcribing", attempt: 1 },
          { id: recent.id, status: "transcribing", attempt: 0 },
        ]),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("fails a memo still stuck transcribing on its last attempt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const stuck = yield* seedMemo({
        status: "transcribing",
        attempt: VOICE_MEMO_ATTEMPTS_MAX - 1,
      });

      yield* TestClock.setTime(
        stuck.updatedAt.getTime() + Duration.toMillis(VOICE_MEMO_TRANSCRIBING_GRACE) + 60_000,
      );
      yield* sweepPendingVoiceMemos;

      expect(yield* transcribeJobs).toHaveLength(0);
      expect(
        yield* db.voiceMemo.findUniqueOrThrow({
          where: { id: stuck.id },
          select: { status: true, failure: true },
        }),
      ).toEqual({ status: "failed", failure: "internal" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it("changes the sweep key every hour so retained jobs never swallow a restart", () => {
    const base = { memoId: "memo", attempt: 0 };
    const hourMs = Duration.toMillis(Duration.hours(1));

    expect(sweepVoiceMemoKey({ ...base, nowMs: hourMs * 5 })).toBe(
      sweepVoiceMemoKey({ ...base, nowMs: hourMs * 5 + 1000 }),
    );
    expect(sweepVoiceMemoKey({ ...base, nowMs: hourMs * 5 })).not.toBe(
      sweepVoiceMemoKey({ ...base, nowMs: hourMs * 6 }),
    );
  });
});
