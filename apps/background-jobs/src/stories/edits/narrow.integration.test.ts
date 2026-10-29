import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  ActivityOpenRequestsSchema,
  activitySubjectKey,
  circleStoryGate,
  STORY_UNGATED_KEY,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order, Schema } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { storyMentionSignals } from "#activity/signals/stories";
import { RetractMemoriesDefinition } from "#jobDefinitions/retractMemories";
import { STORY_MENTION_NOTIFICATION } from "#notifications/storyMention";
import { dropStoryMentionNotifications } from "#notifications/storyMentionCleanup";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { seedRegateStory } from "#stories/regate/testFixtures";
import { narrowStoryBlocks } from "./narrow.ts";

const NarrowTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const STORY_ID = "story-narrow-blocks";

const LEADS = circleStoryGate(PRIVATE_CIRCLE_ID);

const OBSERVED_AT = new Date("2026-10-20T09:00:00.000Z");

const HIDDEN_TEXT = "Dana leaves in March.";

const STEERS = [
  { id: "steer-hidden", blockId: "p1" },
  { id: "steer-elsewhere", blockId: "p9" },
];

const GUIDANCE = [
  { id: "line-agent", authorMemberId: null, steerIds: ["steer-hidden"] },
  { id: "line-person", authorMemberId: BRUNO_MEMBER_ID, steerIds: ["steer-hidden"] },
  { id: "line-elsewhere", authorMemberId: null, steerIds: ["steer-elsewhere"] },
];

const EDIT_MEMORIES = [
  { id: "memory-edit-workspace", scope: { scopeKind: "workspace", scopeKey: "workspace" } },
  {
    id: "memory-edit-leads",
    scope: {
      scopeKind: "circle",
      scopeKey: `circle:${PRIVATE_CIRCLE_ID}`,
      teamId: PRIVATE_CIRCLE_ID,
    },
  },
] as const;

const REVISIONS = [
  { id: "revision-hidden", blockId: "p1" },
  { id: "revision-elsewhere", blockId: "p9" },
];

const MENTIONS = [
  { id: "mention-austin-hidden", memberId: AUSTIN_MEMBER_ID, blockId: "p1" },
  { id: "mention-fabia-hidden", memberId: FABIA_MEMBER_ID, blockId: "p1" },
  { id: "mention-austin-elsewhere", memberId: AUSTIN_MEMBER_ID, blockId: "p9" },
];

const seedSteering = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.storySteer.createMany({
    data: Array.map(STEERS, ({ id, blockId }) => ({
      id,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "edit" as const,
      memberId: FABIA_MEMBER_ID,
      gateKey: STORY_UNGATED_KEY,
      blockId,
      afterText: HIDDEN_TEXT,
    })),
  });
  yield* db.storyGuidance.createMany({
    data: Array.map(GUIDANCE, ({ id, authorMemberId, steerIds }) => ({
      id,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "fact" as const,
      text: HIDDEN_TEXT,
      authorKind: authorMemberId === null ? ("agent" as const) : ("person" as const),
      authorMemberId,
      steerIds,
    })),
  });
});

const seedEditMemories = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(EDIT_MEMORIES, ({ id, scope }) =>
    db.agentMemory.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        ...scope,
        kind: "knowledge",
        text: HIDDEN_TEXT,
        contentHash: id,
        provenance: {
          create: {
            sourceKind: "storyEdit",
            sourceKey: `storyEdit:steer-hidden:${id}`,
            storyId: STORY_ID,
            storySteerId: "steer-hidden",
            observedAt: OBSERVED_AT,
          },
        },
      },
    }),
  );
  yield* db.storyMemoryFact.createMany({
    data: Array.map(EDIT_MEMORIES, ({ id }) => ({
      id: `fact-${id}`,
      storyId: STORY_ID,
      memoryId: id,
    })),
  });
});

const seedRevisions = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(REVISIONS, ({ id, blockId }) =>
    db.storyRevision.create({
      data: {
        id,
        storyId: STORY_ID,
        actorKind: "agent",
        memberId: BRUNO_MEMBER_ID,
        reason: "agentPrompt",
        summary: HIDDEN_TEXT,
        ops: { create: { storyId: STORY_ID, blockId, opKind: "commitStream" } },
      },
    }),
  );
});

const seedMentions = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.notification.createMany({
    data: Array.map(MENTIONS, ({ id, memberId, blockId }) => ({
      id,
      memberId,
      notificationType: STORY_MENTION_NOTIFICATION,
      body: HIDDEN_TEXT,
      tags: ["stories"],
      deleteKeys: [`story::${STORY_ID}`],
      readKeys: [`story::${STORY_ID}`],
      data: { workflow: STORY_MENTION_NOTIFICATION, storyId: STORY_ID, blockId },
    })),
  });
});

const seedMentionActivity = Effect.gen(function* () {
  const hidden = yield* storyMentionSignals({
    payload: { steerId: "steer-hidden" },
    context: {},
    memberIds: [AUSTIN_MEMBER_ID, FABIA_MEMBER_ID],
  });
  const elsewhere = yield* storyMentionSignals({
    payload: { steerId: "steer-elsewhere" },
    context: {},
    memberIds: [AUSTIN_MEMBER_ID],
  });

  yield* recordNotificationSignals([...hidden, ...elsewhere]);
});

const openMentions = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: { memberId, subjectKey: activitySubjectKey("story", STORY_ID) },
      },
      select: { openRequests: true },
    }),
  ).pipe(
    Effect.map(({ openRequests }) =>
      Array.map(
        Schema.decodeUnknownSync(ActivityOpenRequestsSchema)(openRequests),
        ({ identity }) => identity,
      ),
    ),
  );

const narrowHidden = narrowStoryBlocks({
  organizationId: REINTERSECT_ORG_ID,
  storyId: STORY_ID,
  blockIds: ["p1"],
  gate: LEADS,
});

const sortedIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  Array.sort(
    Array.map(rows, ({ id }) => id),
    Order.string,
  );

const retractions = scheduledStoryJobs("retract-memories", RetractMemoriesDefinition.payload);

describe("narrowStoryBlocks", () => {
  it.effect(
    "moves every copy of a passage made private behind its new gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedRegateStory({ storyId: STORY_ID, sources: [], citations: [] });
        yield* seedSteering;
        yield* seedEditMemories;
        yield* seedRevisions;
        yield* seedMentions;

        yield* narrowHidden;

        const steers = yield* db.storySteer.findMany({
          where: { storyId: STORY_ID },
          orderBy: { id: "asc" },
          select: { id: true, gateKey: true },
        });
        const guidance = yield* db.storyGuidance.findMany({
          where: { storyId: STORY_ID },
          orderBy: { id: "asc" },
          select: { id: true, gateKey: true, status: true },
        });
        const facts = yield* db.storyMemoryFact.findMany({
          where: { storyId: STORY_ID },
          select: { id: true, gateKey: true },
        });
        const revisions = yield* db.storyRevision.findMany({
          where: { storyId: STORY_ID },
          orderBy: { id: "asc" },
          select: { id: true, gateKey: true, summary: true },
        });
        const mentions = yield* db.notification.findMany({
          where: { notificationType: STORY_MENTION_NOTIFICATION },
          select: { id: true },
        });

        expect(steers).toStrictEqual([
          { id: "steer-elsewhere", gateKey: STORY_UNGATED_KEY },
          { id: "steer-hidden", gateKey: LEADS },
        ]);
        expect(guidance).toStrictEqual([
          { id: "line-agent", gateKey: LEADS, status: "active" },
          { id: "line-elsewhere", gateKey: STORY_UNGATED_KEY, status: "active" },
          { id: "line-person", gateKey: LEADS, status: "active" },
        ]);
        expect(facts).toStrictEqual([{ id: "fact-memory-edit-leads", gateKey: LEADS }]);
        expect(Array.map(yield* retractions, ({ payload }) => payload)).toStrictEqual([
          { organizationId: REINTERSECT_ORG_ID, memoryIds: ["memory-edit-workspace"] },
        ]);
        expect(revisions).toStrictEqual([
          { id: "revision-elsewhere", gateKey: STORY_UNGATED_KEY, summary: HIDDEN_TEXT },
          { id: "revision-hidden", gateKey: LEADS, summary: HIDDEN_TEXT },
        ]);
        expect(sortedIds(mentions)).toStrictEqual([
          "mention-austin-elsewhere",
          "mention-fabia-hidden",
        ]);
      }).pipe(Effect.provide(NarrowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "takes a hidden mention out of Needs you for whoever can't read it, even once its notification is cleared",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedRegateStory({ storyId: STORY_ID, sources: [], citations: [] });
        yield* seedSteering;
        yield* seedMentions;
        yield* seedMentionActivity;
        yield* db.notification.delete({ where: { id: "mention-austin-hidden" } });

        yield* narrowHidden;

        expect(yield* openMentions(AUSTIN_MEMBER_ID)).toStrictEqual([
          "storyMention:steer-elsewhere",
        ]);
        expect(yield* openMentions(FABIA_MEMBER_ID)).toStrictEqual(["storyMention:steer-hidden"]);
      }).pipe(Effect.provide(NarrowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves every copy alone when everyone who reads the story already passes the gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedRegateStory({
          storyId: STORY_ID,
          audienceTeamId: PRIVATE_CIRCLE_ID,
          sources: [],
          citations: [],
        });
        yield* seedSteering;
        yield* seedEditMemories;
        yield* seedMentions;

        yield* narrowHidden;

        const steers = yield* db.storySteer.findMany({
          where: { storyId: STORY_ID },
          select: { gateKey: true },
        });
        const facts = yield* db.storyMemoryFact.findMany({
          where: { storyId: STORY_ID },
          select: { gateKey: true },
        });

        expect(Array.map(steers, ({ gateKey }) => gateKey)).toStrictEqual([
          STORY_UNGATED_KEY,
          STORY_UNGATED_KEY,
        ]);
        expect(Array.map(facts, ({ gateKey }) => gateKey)).toStrictEqual([
          STORY_UNGATED_KEY,
          STORY_UNGATED_KEY,
        ]);
        expect(yield* retractions).toStrictEqual([]);
        expect(yield* db.notification.count({ where: { id: { startsWith: "mention-" } } })).toBe(3);
      }).pipe(Effect.provide(NarrowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "drops every mention of a purged block, whoever was mentioned",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedRegateStory({ storyId: STORY_ID, sources: [], citations: [] });
        yield* seedMentions;

        const dropped = yield* dropStoryMentionNotifications({
          storyId: STORY_ID,
          blockIds: ["p1"],
          keepReadersOf: Option.none(),
        });
        const left = yield* db.notification.findMany({
          where: { notificationType: STORY_MENTION_NOTIFICATION },
          select: { id: true },
        });

        expect(Array.sort(dropped, Order.string)).toStrictEqual([
          "mention-austin-hidden",
          "mention-fabia-hidden",
        ]);
        expect(sortedIds(left)).toStrictEqual(["mention-austin-elsewhere"]);
      }).pipe(Effect.provide(NarrowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
