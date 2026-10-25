import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { StructuringSchedulingLive } from "@reintersect/background-jobs";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { createFileUpload } from "#__test__/index";
import {
  CircleChatStructuringSchedulerLive,
  scheduleCircleChatStructuring,
} from "#circleChat/scheduling";

const testLayer = CircleChatStructuringSchedulerLive.pipe(
  Layer.provide(StructuringSchedulingLive),
  Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
);

const scheduledKeys = Effect.flatMap(
  BackgroundJobsTest,
  ({ getScheduledJobs }) => getScheduledJobs,
).pipe(Effect.map(Array.map(({ jobId, idempotencyKey }) => ({ jobId, idempotencyKey }))));

interface SeedFiledMemoOptions {
  readonly status: "pending" | "ready";
  readonly ambientAt?: Date;
}

const seedFiledMemo = Effect.fn("test.circleChat.seedFiledMemo")(function* ({
  status,
  ambientAt,
}: SeedFiledMemoOptions) {
  const db = yield* PrismaService;

  const commentId = createId();
  const { orgId } = yield* db.team.findUniqueOrThrow({
    where: { id: ALL_HANDS_TEAM_ID },
    select: { orgId: true },
  });

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      content: { type: "doc", content: [] },
    },
  });

  const upload = yield* createFileUpload({ fileName: "memo.webm", mimeType: "audio/webm" });
  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: orgId,
      fileUploadId: upload.id,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 3000,
      status,
      ambientAt: ambientAt ?? null,
    },
    select: { id: true },
  });

  return { memoId: memo.id, commentId };
});

const claimOf = (memoId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.voiceMemo.findUniqueOrThrow({ where: { id: memoId }, select: { ambientAt: true } }),
  ).pipe(Effect.map(({ ambientAt }) => ambientAt));

describe("CircleChatStructuringScheduler", () => {
  it.effect(
    "advances the place, batch, small talk memory and ambient windows for a message left pending",
    () =>
      Effect.gen(function* () {
        yield* scheduleCircleChatStructuring({
          teamId: "team-1",
          unfiledMessageIds: ["message-1"],
          conversationIds: [],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* scheduledKeys).toEqual([
          { jobId: "structure-chat-place", idempotencyKey: "team-1-1600" },
          { jobId: "structure-chat-batch", idempotencyKey: "team-1-21000" },
          {
            jobId: "extract-circle-chat-smalltalk-memory",
            idempotencyKey: "extract-circle-chat-smalltalk-memory:team-1-3601000",
          },
          { jobId: "circle-agent-ambient", idempotencyKey: "circle-agent-ambient:team-1-31000" },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("advances only the small talk memory window when an unfiled edit rewinds it", () =>
    Effect.gen(function* () {
      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: [],
        activity: { id: createUlid(1000), occurredAt: 1000 },
        smalltalkRewindEntryId: createUlid(500),
      });

      expect(yield* scheduledKeys).toEqual([
        {
          jobId: "extract-circle-chat-smalltalk-memory",
          idempotencyKey: "extract-circle-chat-smalltalk-memory:team-1-3601000",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rechecks an edited message under its edit key, straight away", () =>
    Effect.gen(function* () {
      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: [],
        activity: { id: createUlid(1000), occurredAt: 1000 },
        recheck: { placeRequestKey: "edit-message-1-1000", messageIds: ["message-1"] },
      });

      expect(yield* scheduledKeys).toEqual([
        { jobId: "structure-chat-recheck", idempotencyKey: "edit-message-1-1000" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("advances the card window of a conversation a message was filed into", () =>
    Effect.gen(function* () {
      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: ["post-1", "post-1"],
        activity: { id: createUlid(1000), occurredAt: 1000 },
      });

      expect(yield* scheduledKeys).toEqual([
        { jobId: "refresh-conversation-card", idempotencyKey: "post-1-16000" },
        { jobId: "refresh-conversation-card", idempotencyKey: "post-1-1300-state" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "advances the circle's promise and ambient lanes for a message sent straight into a conversation",
    () =>
      Effect.gen(function* () {
        yield* scheduleCircleChatStructuring({
          teamId: "team-1",
          unfiledMessageIds: [],
          filedMessageIds: ["message-1"],
          conversationIds: ["post-1"],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* scheduledKeys).toEqual([
          { jobId: "refresh-conversation-card", idempotencyKey: "post-1-16000" },
          { jobId: "refresh-conversation-card", idempotencyKey: "post-1-1300-state" },
          {
            jobId: "extract-circle-chat-promises",
            idempotencyKey: "extract-circle-chat-promises:team-1-2000",
          },
          { jobId: "circle-agent-ambient", idempotencyKey: "circle-agent-ambient:team-1-31000" },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "claims a transcribed memo a person filed, at the filing's activity time, before advancing the ambient window",
    () =>
      Effect.gen(function* () {
        const { memoId, commentId } = yield* seedFiledMemo({ status: "ready" });

        yield* scheduleCircleChatStructuring({
          teamId: ALL_HANDS_TEAM_ID,
          unfiledMessageIds: [],
          filedMessageIds: [commentId],
          conversationIds: [ALL_HANDS_LAUNCH_RETRO_POST_ID],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* claimOf(memoId)).toEqual(new Date(1000));
        expect(yield* scheduledKeys).toContainEqual({
          jobId: "circle-agent-ambient",
          idempotencyKey: `circle-agent-ambient:${ALL_HANDS_TEAM_ID}-31000`,
        });
      }).pipe(Effect.provide(Layer.merge(testLayer, createAllDbsLayer({ seed: true })))),
    { timeout: 60_000 },
  );

  it.effect(
    "claims a transcribed memo a person moved into a conversation and opens the ambient window for it",
    () =>
      Effect.gen(function* () {
        const { memoId, commentId } = yield* seedFiledMemo({ status: "ready" });

        yield* scheduleCircleChatStructuring({
          teamId: ALL_HANDS_TEAM_ID,
          unfiledMessageIds: [],
          correctedMessageIds: [commentId],
          conversationIds: [ALL_HANDS_LAUNCH_RETRO_POST_ID],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* claimOf(memoId)).toEqual(new Date(1000));
        expect(yield* scheduledKeys).toContainEqual({
          jobId: "circle-agent-ambient",
          idempotencyKey: `circle-agent-ambient:${ALL_HANDS_TEAM_ID}-31000`,
        });
      }).pipe(Effect.provide(Layer.merge(testLayer, createAllDbsLayer({ seed: true })))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the ambient window alone when a correction moves no unclaimed memo",
    () =>
      Effect.gen(function* () {
        yield* scheduleCircleChatStructuring({
          teamId: ALL_HANDS_TEAM_ID,
          unfiledMessageIds: [],
          correctedMessageIds: ["typed-message"],
          conversationIds: [ALL_HANDS_LAUNCH_RETRO_POST_ID],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(
          Array.filter(yield* scheduledKeys, ({ jobId }) => jobId === "circle-agent-ambient"),
        ).toEqual([]);
      }).pipe(Effect.provide(Layer.merge(testLayer, createAllDbsLayer({ seed: true })))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a filed memo that is still transcribing or was already claimed alone",
    () =>
      Effect.gen(function* () {
        const pending = yield* seedFiledMemo({ status: "pending" });
        const claimed = yield* seedFiledMemo({ status: "ready", ambientAt: new Date(500) });

        yield* scheduleCircleChatStructuring({
          teamId: ALL_HANDS_TEAM_ID,
          unfiledMessageIds: [],
          filedMessageIds: [pending.commentId, claimed.commentId],
          conversationIds: [ALL_HANDS_LAUNCH_RETRO_POST_ID],
          activity: { id: createUlid(1000), occurredAt: 1000 },
        });

        expect(yield* claimOf(pending.memoId)).toBeNull();
        expect(yield* claimOf(claimed.memoId)).toEqual(new Date(500));
      }).pipe(Effect.provide(Layer.merge(testLayer, createAllDbsLayer({ seed: true })))),
    { timeout: 60_000 },
  );
});
