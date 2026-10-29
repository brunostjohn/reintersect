import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload } from "#stories/jobs/contract";
import {
  StoryEmbeddingsTestLayer,
  StorySchedulingTestLayer,
  scheduledStoryJobs,
} from "#stories/jobs/testFixtures";
import { conversationUnits } from "#stories/units/conversation";
import { memoContent, seedStoryMemo, speakStoryMemo } from "#stories/units/memoTestFixtures";
import { conversationUnitKey, dmWindowUnitKey } from "#stories/units/types";
import { commitStoryUnits } from "./commit.ts";
import { refreshMemoStoryUnits } from "./memo.ts";

const MemoSweepTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
  StoryEmbeddingsTestLayer,
);

const BASE = Date.parse("2030-07-08T09:00:00.000Z");

const at = (minutes: number) => new Date(BASE + minutes * 60_000);

const assignedUnitKeys = Effect.map(
  scheduledStoryJobs(ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload),
  (jobs) => Array.flatMap(jobs, ({ payload }) => payload.unitKeys),
);

const storedHash = (sourceKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.storyUnit.findUnique({
        where: { organizationId_sourceKey: { organizationId: REINTERSECT_ORG_ID, sourceKey } },
        select: { textHash: true },
      }),
      (row) => row?.textHash ?? null,
    ),
  );

describe("refreshMemoStoryUnits", () => {
  it.effect("re-sweeps the conversation holding a memo once its transcript lands", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
      const commentId = createId();
      const upload = createId();

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          content: memoContent(upload),
          createdAt: at(1),
        },
      });

      const memoId = yield* seedStoryMemo({
        fileUploadId: upload,
        status: "transcribing",
        senderMemberId: AUSTIN_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        commentId,
      });
      const swept = yield* conversationUnits({
        organizationId: REINTERSECT_ORG_ID,
        ids: [postId],
      });

      yield* commitStoryUnits({ organizationId: REINTERSECT_ORG_ID, units: swept });
      yield* refreshMemoStoryUnits(memoId);

      const beforeTranscript = yield* storedHash(conversationUnitKey(postId));

      yield* speakStoryMemo(memoId);
      yield* refreshMemoStoryUnits(memoId);

      const afterTranscript = yield* storedHash(conversationUnitKey(postId));

      expect(beforeTranscript).toBe(swept[0]?.draft.textHash);
      expect(afterTranscript).not.toBeNull();
      expect(afterTranscript).not.toBe(beforeTranscript);
      expect(yield* assignedUnitKeys).toContain(conversationUnitKey(postId));
    }).pipe(Effect.provide(MemoSweepTestLayer)),
  );

  it.effect("does nothing while the Stories jobs are switched off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
      const commentId = createId();
      const upload = createId();

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          content: memoContent(upload),
          createdAt: at(1),
        },
      });

      const memoId = yield* seedStoryMemo({
        fileUploadId: upload,
        status: "transcribing",
        senderMemberId: AUSTIN_MEMBER_ID,
        teamId: ALL_HANDS_TEAM_ID,
        commentId,
      });

      yield* speakStoryMemo(memoId);
      yield* refreshMemoStoryUnits(memoId).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]]))),
      );

      expect(yield* storedHash(conversationUnitKey(postId))).toBeNull();
      expect(yield* assignedUnitKeys).toStrictEqual([]);
    }).pipe(Effect.provide(MemoSweepTestLayer)),
  );

  it.effect("re-sweeps the DM window holding a transcribed memo", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const askId = createId();
      const memoMessageId = createId();
      const upload = createId();

      yield* db.memberChatMessage.createMany({
        data: [
          {
            id: askId,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: textDocument("Where did Acme land on the pricing floor this week?"),
            createdAt: at(0),
          },
          {
            id: memoMessageId,
            fromMemberId: AUSTIN_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            content: memoContent(upload),
            createdAt: at(3),
          },
        ],
      });

      const memoId = yield* seedStoryMemo({
        fileUploadId: upload,
        status: "ready",
        senderMemberId: AUSTIN_MEMBER_ID,
        memberChatMessageId: memoMessageId,
      });
      const windowKey = dmWindowUnitKey({
        memberId: BRUNO_MEMBER_ID,
        otherMemberId: AUSTIN_MEMBER_ID,
        firstMessageId: askId,
      });

      yield* TestClock.setTime(BASE + 24 * 60 * 60_000);
      yield* refreshMemoStoryUnits(memoId);

      expect(yield* storedHash(windowKey)).not.toBeNull();
      expect(yield* assignedUnitKeys).toContain(windowKey);
    }).pipe(Effect.provide(MemoSweepTestLayer)),
  );

  it.effect("leaves a staged message's memo alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
      const commentId = createId();
      const upload = createId();

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId,
          authorId: BRUNO_MEMBER_ID,
          content: memoContent(upload),
          uploadStaged: true,
          createdAt: at(1),
        },
      });

      const memoId = yield* seedStoryMemo({
        fileUploadId: upload,
        status: "ready",
        teamId: ALL_HANDS_TEAM_ID,
        commentId,
      });

      yield* refreshMemoStoryUnits(memoId);

      expect(yield* storedHash(conversationUnitKey(postId))).toBeNull();
      expect(yield* assignedUnitKeys).toStrictEqual([]);
    }).pipe(Effect.provide(MemoSweepTestLayer)),
  );
});
