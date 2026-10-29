import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pairStoryGate } from "@reintersect/effect/schema";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Exit, HashMap, Layer, Option, Order, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { AddJobError } from "#exports/errors/index";
import { ASSIGN_TEST_TIMEOUT, seedStory, seedUnits } from "#stories/assign/testFixtures";
import {
  ASSIGN_STORY_UNITS_JOB,
  AssignStoryUnitsPayload,
  DETECT_STORY_THEMES_JOB,
  DetectStoryThemesPayload,
  PURGE_STORY_EVIDENCE_JOB,
  PurgeStoryEvidencePayload,
  WRITE_STORY_JOB,
  WriteStoryPayload,
} from "#stories/jobs/contract";
import {
  StoryEmbeddingsTestLayer,
  StorySchedulingTestLayer,
  scheduledStoryJobs,
} from "#stories/jobs/testFixtures";
import { makeCirclePublic } from "#stories/regate/testFixtures";
import { StoryScheduling } from "#stories/scheduling";
import { codingSessionUnitText, storyUnitTextHash } from "#stories/units/text";
import {
  codingSessionUnitKey,
  conversationUnitKey,
  dmWindowUnitKey,
  STORY_UNIT_WORKSPACE_ROOM,
} from "#stories/units/types";
import { STORY_SWEEP_LAG, sweepOrganizationUnits } from "./run.ts";
import {
  STORY_BACKFILL_MARKER_FEED,
  STORY_SWEEP_FEED_VERSIONS,
  STORY_SWEEP_FEEDS,
} from "./types.ts";

const HOUR = Duration.toMillis(Duration.hours(1));

const PAIR_ROOM = pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);

const BACKFILL_SWEEP_REPEATS = 4;

const SweepTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
  StoryEmbeddingsTestLayer,
);

const FailingAssignmentTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  StoryEmbeddingsTestLayer,
  Layer.succeed(
    StoryScheduling,
    StoryScheduling.make({
      markStoryDirty: () => Effect.void,
      scheduleStoryWindow: () => Effect.void,
      deferStoryWrite: () => Effect.void,
      requeueStoryWrite: () => Effect.succeed(false),
      clearConflictRequeues: () => Effect.void,
      clearUrgentMark: () => Effect.void,
      requestStoryWrite: () => Effect.void,
      requestDetection: () => Effect.void,
      requestEvidencePurge: () => Effect.void,
      requestRegate: () => Effect.void,
      requestStorySearchSync: () => Effect.void,
      requestBrief: () => Effect.void,
      requestAgentRun: () => Effect.void,
      requestEditRecord: () => Effect.void,
      requestMerge: () => Effect.void,
      assignUnits: () =>
        Effect.fail(
          new AddJobError({ jobId: ASSIGN_STORY_UNITS_JOB, originalError: Option.none() }),
        ),
      sweepOrganizations: () => Effect.void,
      continueSweep: () => Effect.void,
    }),
  ),
);

const cursorFeeds = Effect.flatMap(PrismaService, (db) =>
  Effect.map(
    db.storyUnitCursor.findMany({
      where: { organizationId: REINTERSECT_ORG_ID },
      select: { feed: true, cursor: true },
    }),
    (rows) =>
      Array.sort(
        rows,
        Order.mapInput(Order.string, (row: { readonly feed: string }) => row.feed),
      ),
  ),
);

const backfillMarked = Effect.map(cursorFeeds, (feeds) =>
  Array.some(feeds, ({ feed }) => feed === STORY_BACKFILL_MARKER_FEED),
);

const sweepThroughBackfill = sweepOrganizationUnits(REINTERSECT_ORG_ID).pipe(
  Effect.repeat({ until: () => backfillMarked, times: BACKFILL_SWEEP_REPEATS }),
);

describe("sweepOrganizationUnits", () => {
  it.effect(
    "hands changed units to assignment grouped by room and stores every feed cursor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* makeCirclePublic(ALL_HANDS_TEAM_ID);

        const nowMs = Date.now();
        const postIds = yield* Effect.all([
          seedConversation(ALL_HANDS_TEAM_ID),
          seedConversation(ALL_HANDS_TEAM_ID),
        ]);

        yield* db.memberChatMessage.create({
          data: {
            id: "sweep-dm-1",
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: textDocument("Can we move the pricing review to Thursday?"),
            createdAt: new Date(nowMs - HOUR),
          },
        });
        yield* TestClock.setTime(nowMs + HOUR);
        yield* sweepThroughBackfill;

        const jobs = yield* scheduledStoryJobs(ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload);
        const units = yield* db.storyUnit.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
          select: { sourceKey: true, roomKey: true },
        });
        const roomOf = HashMap.fromIterable(
          Array.map(units, ({ sourceKey, roomKey }) => [sourceKey, roomKey] as const),
        );
        const roomOfJob = (unitKey: string) =>
          Option.map(
            Array.findFirst(jobs, ({ payload }) => Array.contains(payload.unitKeys, unitKey)),
            ({ payload }) => payload.roomKey,
          );
        const misplaced = Array.flatMap(jobs, ({ payload }) =>
          Array.filter(
            payload.unitKeys,
            (unitKey) => !Option.contains(HashMap.get(roomOf, unitKey), payload.roomKey),
          ),
        );
        const dmKey = dmWindowUnitKey({
          memberId: BRUNO_MEMBER_ID,
          otherMemberId: AUSTIN_MEMBER_ID,
          firstMessageId: "sweep-dm-1",
        });

        expect(misplaced).toStrictEqual([]);
        expect(Array.map(postIds, (postId) => roomOfJob(conversationUnitKey(postId)))).toEqual([
          Option.some("workspace"),
          Option.some("workspace"),
        ]);
        expect(roomOfJob(dmKey)).toEqual(Option.some(PAIR_ROOM));
        expect(Array.map(yield* cursorFeeds, ({ feed }) => feed)).toStrictEqual([
          "agentChat",
          "agentChatDeleted",
          "backfill",
          "call",
          "codingSession",
          "conversation",
          "dmWindow",
          "tombstone",
        ]);
      }).pipe(Effect.provide(SweepTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "detects every room once when the first sweep finishes, and not again on a quiet tick",
    () =>
      Effect.gen(function* () {
        yield* seedConversation(ALL_HANDS_TEAM_ID);
        yield* TestClock.setTime(Date.now() + HOUR);
        yield* sweepThroughBackfill;

        const first = yield* scheduledStoryJobs(DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload);

        yield* TestClock.adjust(Duration.minutes(5));
        yield* sweepOrganizationUnits(REINTERSECT_ORG_ID);

        const detections = yield* scheduledStoryJobs(
          DETECT_STORY_THEMES_JOB,
          DetectStoryThemesPayload,
        );

        expect(Array.map(first, ({ payload }) => payload)).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            roomKey: STORY_UNIT_WORKSPACE_ROOM,
            trigger: "backfill",
          },
        ]);
        expect(detections).toHaveLength(1);
        expect(
          Array.filter(yield* cursorFeeds, ({ feed }) => feed === STORY_BACKFILL_MARKER_FEED),
        ).toHaveLength(1);
      }).pipe(Effect.provide(SweepTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "keeps its cursor behind activity from the last 30 seconds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const card = yield* db.conversationCard.findUniqueOrThrow({
          where: { id: postId },
          select: { updatedAt: true },
        });
        const nowMs = card.updatedAt.getTime() + Duration.toMillis(Duration.seconds(10));

        yield* TestClock.setTime(nowMs);
        yield* sweepOrganizationUnits(REINTERSECT_ORG_ID);

        const cursors = yield* cursorFeeds;
        const unit = yield* db.storyUnit.findUnique({
          where: {
            organizationId_sourceKey: {
              organizationId: REINTERSECT_ORG_ID,
              sourceKey: conversationUnitKey(postId),
            },
          },
          select: { sourceKey: true },
        });

        expect(
          Array.findFirst(cursors, ({ feed }) => feed === "conversation").pipe(
            Option.map(({ cursor }) => cursor),
          ),
        ).toEqual(
          Option.some({
            at: nowMs - Duration.toMillis(STORY_SWEEP_LAG),
            id: "",
            version: STORY_SWEEP_FEED_VERSIONS.conversation,
          }),
        );
        expect(unit).toStrictEqual({ sourceKey: conversationUnitKey(postId) });
      }).pipe(Effect.provide(SweepTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "re-reads a feed from the start once its text version changes and rebuilds the unit text",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sessionId = createId();
        const unitKey = codingSessionUnitKey(sessionId);
        const parkedAt = Date.now() + HOUR;
        const unitHash = Effect.map(
          db.storyUnit.findUniqueOrThrow({
            where: {
              organizationId_sourceKey: { organizationId: REINTERSECT_ORG_ID, sourceKey: unitKey },
            },
            select: { textHash: true },
          }),
          ({ textHash }) => textHash,
        );

        yield* db.agentCodingSession.create({
          data: {
            id: sessionId,
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            host: "claudeCode",
            hostSessionId: sessionId,
            lastEventAt: new Date(),
          },
        });
        yield* db.agentCodingSessionEvent.createMany({
          data: [
            { sessionId, seq: 0, role: "person", text: "fix the digest", observedAt: new Date() },
            { sessionId, seq: 1, role: "agent", text: "Fixed.", observedAt: new Date() },
          ],
        });
        yield* seedUnits([{ sourceKey: unitKey, sourceId: sessionId, kind: "codingSession" }]);
        yield* db.storyUnitCursor.createMany({
          data: Array.map(STORY_SWEEP_FEEDS, (feed) => ({
            organizationId: REINTERSECT_ORG_ID,
            feed,
            cursor: { at: parkedAt, id: "", version: STORY_SWEEP_FEED_VERSIONS[feed] },
          })),
        });
        yield* TestClock.setTime(parkedAt + HOUR);
        yield* sweepOrganizationUnits(REINTERSECT_ORG_ID);

        const parked = yield* unitHash;

        yield* db.storyUnitCursor.update({
          where: {
            organizationId_feed: { organizationId: REINTERSECT_ORG_ID, feed: "codingSession" },
          },
          data: {
            cursor: { at: parkedAt, id: "", version: STORY_SWEEP_FEED_VERSIONS.codingSession - 1 },
          },
        });
        yield* sweepOrganizationUnits(REINTERSECT_ORG_ID);

        const coding = Array.findFirst(yield* cursorFeeds, ({ feed }) => feed === "codingSession");

        expect(parked).toBe(`hash-${unitKey}`);
        expect(yield* unitHash).toBe(storyUnitTextHash(codingSessionUnitText(["fix the digest"])));
        expect(Option.map(coding, ({ cursor }) => cursor)).toEqual(
          Option.some({
            at: parkedAt + HOUR - Duration.toMillis(STORY_SWEEP_LAG),
            id: "",
            version: STORY_SWEEP_FEED_VERSIONS.codingSession,
          }),
        );
      }).pipe(Effect.provide(SweepTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a feed cursor where it was when the batch can't reach assignment",
    () =>
      Effect.gen(function* () {
        yield* seedConversation(ALL_HANDS_TEAM_ID);
        yield* TestClock.setTime(Date.now() + HOUR);

        const exit = yield* Effect.exit(sweepOrganizationUnits(REINTERSECT_ORG_ID));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* cursorFeeds).toStrictEqual([]);
      }).pipe(Effect.provide(FailingAssignmentTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "drops units of deleted conversations and orphaned DM windows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const nowMs = Date.now();
        const orphanKey = dmWindowUnitKey({
          memberId: BRUNO_MEMBER_ID,
          otherMemberId: AUSTIN_MEMBER_ID,
          firstMessageId: "sweep-gone-first",
        });
        const deletedKey = conversationUnitKey("sweep-deleted-post");

        yield* seedStory("sweep-dm-story");
        yield* seedUnits([
          {
            sourceKey: orphanKey,
            sourceId: "sweep-gone-first",
            kind: "dmWindow",
            roomKey: PAIR_ROOM,
          },
          { sourceKey: deletedKey, sourceId: "sweep-deleted-post" },
        ]);
        yield* db.storySource.create({
          data: {
            storyId: "sweep-dm-story",
            organizationId: REINTERSECT_ORG_ID,
            kind: "dmWindow",
            sourceKey: orphanKey,
            dmMemberAId: BRUNO_MEMBER_ID,
            dmMemberBId: AUSTIN_MEMBER_ID,
            dmFirstMessageId: "sweep-gone-first",
            assignedBy: "person",
            assignedRule: "person",
            state: "active",
            occurredAt: new Date(nowMs - HOUR),
            lastActivityAt: new Date(nowMs - HOUR),
          },
        });
        yield* db.structuringTombstone.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              kind: "dmMessage",
              entityId: "sweep-gone-first",
              deletedAt: new Date(nowMs - HOUR),
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              kind: "conversation",
              entityId: "sweep-deleted-post",
              deletedAt: new Date(nowMs - HOUR),
            },
          ],
        });
        yield* TestClock.setTime(nowMs + HOUR);
        yield* sweepOrganizationUnits(REINTERSECT_ORG_ID);

        const remaining = yield* db.storyUnit.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, sourceKey: { in: [orphanKey, deletedKey] } },
          select: { sourceKey: true },
        });
        const source = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "sweep-dm-story", sourceKey: orphanKey },
          select: { state: true },
        });
        const writes = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

        expect(remaining).toStrictEqual([]);
        expect(source.state).toBe("gone");
        expect(
          Array.map(writes, ({ payload }) => [payload.storyId, payload.urgency]),
        ).toStrictEqual([["sweep-dm-story", "normal"]]);
      }).pipe(Effect.provide(SweepTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "queues an evidence purge for every deleted message and conversation, mid-window DMs included",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const nowMs = Date.now();
        const deletedAt = new Date(nowMs - HOUR);

        yield* db.structuringTombstone.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              kind: "dmMessage",
              entityId: "sweep-mid-window",
              deletedAt,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              kind: "conversation",
              entityId: "sweep-gone-post",
              deletedAt,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              kind: "message",
              entityId: "sweep-gone-comment",
              deletedAt,
            },
          ],
        });
        yield* TestClock.setTime(nowMs + HOUR);
        yield* sweepOrganizationUnits(REINTERSECT_ORG_ID);

        const purges = yield* scheduledStoryJobs(
          PURGE_STORY_EVIDENCE_JOB,
          PurgeStoryEvidencePayload,
        );
        const refs = Array.flatMap(purges, ({ payload }) =>
          Array.filter(
            payload.refs,
            ({ id }) => payload.organizationId === REINTERSECT_ORG_ID && id.startsWith("sweep-"),
          ),
        );

        expect(refs).toStrictEqual([
          { kind: "chatMessage", id: "sweep-gone-comment" },
          { kind: "conversation", id: "sweep-gone-post" },
          { kind: "dmMessage", id: "sweep-mid-window" },
        ]);
      }).pipe(Effect.provide(SweepTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
