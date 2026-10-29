import type { ApplyCascadeOptions, CascadeUnit } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, decisionSourceKey, pairStoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Order } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "#stories/regate/contract";
import { conversationUnitKey } from "#stories/units/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { applyCascade, writeCascade } from "./apply.ts";
import {
  ASSIGN_AT,
  ASSIGN_LATER,
  ASSIGN_TEST_TIMEOUT,
  decisionRow,
  publishDecision,
  seedStory,
  sourceRow,
} from "./testFixtures.ts";

const [PAIR_A, PAIR_B] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

const ApplyTestLayer = Layer.merge(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer);

const requestedRegates = Effect.map(
  scheduledStoryJobs(REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload),
  (jobs) =>
    Array.map(jobs, ({ payload }) => ({
      organizationId: payload.organizationId,
      scope: payload.scope,
    })),
);

const conversationUnit = (postId: string, embedding: ReadonlyArray<number>) =>
  ({
    unitKey: conversationUnitKey(postId),
    kind: "conversation",
    sourceId: postId,
    gate: Option.none(),
    eligible: true,
    embedding: Option.some(embedding),
    startedAt: ASSIGN_AT,
    lastActivityAt: ASSIGN_LATER,
    memberships: [],
    triggers: [],
  }) satisfies CascadeUnit;

interface PostRowOptions {
  readonly storyId: string;
  readonly postId: string;
  readonly state: "active" | "removed" | "gone";
  readonly assignedBy?: "machine" | "person";
}

const postRow = ({ storyId, postId, state, assignedBy }: PostRowOptions) =>
  sourceRow({ storyId, sourceKey: conversationUnitKey(postId), postId, state, assignedBy });

const rowsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.findMany({ where: { storyId }, orderBy: { sourceKey: "asc" } }),
  );

const profileOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyThemeProfile.findUnique({
      where: { storyId },
      select: { centroid: true, unitCount: true },
    }),
  );

const crashingBeforeDecisions = (db: PrismaService) =>
  ({
    ...db,
    teamMessageBoardPostDecision: {
      ...db.teamMessageBoardPostDecision,
      findMany: () => Effect.dieMessage("worker stopped before Decisions were derived"),
    },
  }) as unknown as PrismaService;

describe("applyCascade", () => {
  it.effect(
    "inserts new sources, revives gone ones and never touches a removed row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [fresh, removed, gone] = yield* Effect.all(
          Array.makeBy(3, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        yield* seedStory("launch");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: removed, state: "removed" }),
            postRow({ storyId: "launch", postId: gone, state: "gone", assignedBy: "machine" }),
          ],
        });
        yield* db.storyThemeProfile.create({
          data: { storyId: "launch", centroid: [1, 0, 0], unitCount: 1 },
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: conversationUnit(fresh, [0, 1, 0]),
              storyId: "launch",
              rule: "similar",
              score: 0.8,
            },
            {
              unit: conversationUnit(removed, [0, 0, 1]),
              storyId: "launch",
              rule: "explicit",
              score: 1,
            },
            {
              unit: conversationUnit(gone, [0, 0, 1]),
              storyId: "launch",
              rule: "judge",
              score: 0.7,
            },
          ],
          refreshed: [],
          gone: [],
        });
        const rows = yield* rowsOf("launch");
        const rowFor = (postId: string) =>
          Array.findFirst(rows, (row) => row.postId === postId).pipe(Option.getOrThrow);

        expect(result).toStrictEqual({
          inserted: 1,
          revived: 1,
          gone: 0,
          profiled: 1,
          decisions: { inserted: 0, revived: 0, retired: 0 },
          decisionStoryIds: [],
          regates: [],
        });
        expect(rows).toHaveLength(3);
        expect(rowFor(fresh)).toMatchObject({
          kind: "conversation",
          sourceKey: conversationUnitKey(fresh),
          assignedBy: "machine",
          assignedRule: "similar",
          score: 0.8,
          state: "active",
          gateKind: "story",
          gateKey: "story",
          gateTeamId: null,
          occurredAt: ASSIGN_AT,
          lastActivityAt: ASSIGN_LATER,
        });
        expect(rowFor(removed)).toMatchObject({
          assignedBy: "person",
          assignedRule: "person",
          score: null,
          state: "removed",
          lastActivityAt: ASSIGN_AT,
        });
        expect(rowFor(gone)).toMatchObject({
          assignedBy: "machine",
          assignedRule: "judge",
          score: 0.7,
          state: "active",
          lastActivityAt: ASSIGN_LATER,
        });
        expect(rowFor(gone).stateChangedAt).not.toBeNull();
        expect(yield* profileOf("launch")).toStrictEqual({ centroid: [0.5, 0.5, 0], unitCount: 2 });
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "starts a missing profile and restarts one whose dimensions changed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [first, second, third, fourth] = yield* Effect.all(
          Array.makeBy(4, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        yield* seedStory("fresh");
        yield* seedStory("resized");
        yield* db.storyThemeProfile.create({
          data: { storyId: "resized", centroid: [1, 0], unitCount: 5 },
        });

        yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: conversationUnit(first, [1, 0, 0]),
              storyId: "fresh",
              rule: "similar",
              score: 0.8,
            },
            {
              unit: conversationUnit(second, [0, 1, 0]),
              storyId: "fresh",
              rule: "similar",
              score: 0.8,
            },
            {
              unit: conversationUnit(third, [0, 0, 1]),
              storyId: "resized",
              rule: "judge",
              score: 0.7,
            },
            {
              unit: { ...conversationUnit(fourth, [1, 1, 1]), embedding: Option.none() },
              storyId: "resized",
              rule: "judge",
              score: 0.7,
            },
          ],
          refreshed: [],
          gone: [],
        });

        expect(yield* profileOf("fresh")).toStrictEqual({ centroid: [0.5, 0.5, 0], unitCount: 2 });
        expect(yield* profileOf("resized")).toStrictEqual({ centroid: [0, 0, 1], unitCount: 1 });
        expect(yield* rowsOf("resized")).toHaveLength(2);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "revives a person-added gone row without rewriting who added it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const returning = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* seedStory("launch");
        yield* db.storySource.create({
          data: {
            ...postRow({ storyId: "launch", postId: returning, state: "gone" }),
            assignedByMemberId: BRUNO_MEMBER_ID,
          },
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: conversationUnit(returning, [1, 0, 0]),
              storyId: "launch",
              rule: "judge",
              score: 0.7,
            },
          ],
          refreshed: [],
          gone: [],
        });
        const row = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "launch", sourceKey: conversationUnitKey(returning) },
        });

        expect(result.revived).toBe(1);
        expect(row).toMatchObject({
          state: "active",
          assignedBy: "person",
          assignedRule: "person",
          assignedByMemberId: BRUNO_MEMBER_ID,
          score: null,
          lastActivityAt: ASSIGN_LATER,
        });
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "marks every machine row of a gone unit, keeps a person's, and asks regate to narrow kept units",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [leaving, kept] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        yield* seedStory("launch");
        yield* seedStory("billing");
        yield* seedStory("office");
        yield* seedStory("roadmap");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: leaving, state: "active", assignedBy: "machine" }),
            postRow({
              storyId: "billing",
              postId: leaving,
              state: "active",
              assignedBy: "machine",
            }),
            postRow({ storyId: "office", postId: leaving, state: "removed" }),
            postRow({ storyId: "roadmap", postId: leaving, state: "active" }),
            postRow({ storyId: "launch", postId: kept, state: "active" }),
          ],
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [
            {
              ...conversationUnit(kept, [1, 0, 0]),
              gate: Option.some(circleStoryGate(ALL_HANDS_TEAM_ID)),
            },
          ],
          gone: [conversationUnitKey(leaving)],
        });
        const states = yield* db.storySource.findMany({
          where: { sourceKey: conversationUnitKey(leaving) },
          orderBy: { storyId: "asc" },
          select: { storyId: true, state: true },
        });
        const refreshed = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "launch", sourceKey: conversationUnitKey(kept) },
        });

        expect(result.gone).toBe(2);
        expect(states).toStrictEqual([
          { storyId: "billing", state: "gone" },
          { storyId: "launch", state: "gone" },
          { storyId: "office", state: "removed" },
          { storyId: "roadmap", state: "active" },
        ]);
        expect(refreshed).toMatchObject({
          gateKind: "story",
          gateKey: "story",
          gateTeamId: null,
          lastActivityAt: ASSIGN_LATER,
          state: "active",
          assignedRule: "person",
        });
        expect(result.regates).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
          },
        ]);
        expect(yield* requestedRegates).toStrictEqual(result.regates);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "never widens a stored gate when a kept unit's gate opens up",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const kept = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);

        yield* seedStory("launch");
        yield* db.storySource.create({
          data: {
            ...postRow({ storyId: "launch", postId: kept, state: "active" }),
            ...gateColumns(gate),
          },
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [conversationUnit(kept, [1, 0, 0])],
          gone: [],
        });
        const row = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "launch", sourceKey: conversationUnitKey(kept) },
        });

        expect(row).toMatchObject({
          gateKind: "circle",
          gateKey: gate,
          gateTeamId: ALL_HANDS_TEAM_ID,
          lastActivityAt: ASSIGN_LATER,
        });
        expect(result.regates).toStrictEqual([]);
        expect(yield* requestedRegates).toStrictEqual([]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "revives a gone row without rewriting its gate and asks regate when the unit is narrower",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const returning = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* seedStory("launch");
        yield* db.storySource.create({
          data: postRow({ storyId: "launch", postId: returning, state: "gone" }),
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: {
                ...conversationUnit(returning, [1, 0, 0]),
                gate: Option.some(circleStoryGate(ALL_HANDS_TEAM_ID)),
              },
              storyId: "launch",
              rule: "similar",
              score: 0.8,
            },
          ],
          refreshed: [],
          gone: [],
        });
        const row = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "launch", sourceKey: conversationUnitKey(returning) },
        });

        expect(row).toMatchObject({ state: "active", gateKind: "story", gateKey: "story" });
        expect(result.regates).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
          },
        ]);
        expect(yield* requestedRegates).toStrictEqual(result.regates);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "writes a DM window's pair and first message from its gate",
    () =>
      Effect.gen(function* () {
        yield* seedStory("pair");

        const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
        const sourceKey = `dm:${PAIR_A}:${PAIR_B}:first-message`;

        yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: {
                ...conversationUnit("unused", [1, 0, 0]),
                unitKey: sourceKey,
                kind: "dmWindow",
                sourceId: "first-message",
                gate: Option.some(gate),
              },
              storyId: "pair",
              rule: "explicit",
              score: 1,
            },
          ],
          refreshed: [],
          gone: [],
        });

        expect(yield* rowsOf("pair")).toMatchObject([
          {
            kind: "dmWindow",
            sourceKey,
            postId: null,
            dmMemberAId: PAIR_A,
            dmMemberBId: PAIR_B,
            dmFirstMessageId: "first-message",
            dmLastMessageId: null,
            gateKind: "pair",
            gateKey: gate,
            gatePairAId: PAIR_A,
            gatePairBId: PAIR_B,
          },
        ]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});

describe("applyCascade derived Decisions", () => {
  it.effect(
    "derives every Decision on a joining post with the conversation's gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [joining, sunk] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const earlier = yield* publishDecision({
          postId: joining,
          title: "Price the pilot monthly",
          createdAt: ASSIGN_AT,
        });
        const current = yield* publishDecision({
          postId: joining,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_LATER,
        });
        const absorbed = yield* publishDecision({
          postId: sunk,
          title: "Skip the office move",
          createdAt: ASSIGN_AT,
        });
        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);

        yield* seedStory("launch");
        yield* seedStory("sink", { dismissedAt: ASSIGN_AT });
        yield* db.storySource.create({
          data: postRow({ storyId: "sink", postId: sunk, state: "active" }),
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: { ...conversationUnit(joining, [1, 0, 0]), gate: Option.some(gate) },
              storyId: "launch",
              rule: "similar",
              score: 0.8,
            },
          ],
          refreshed: [conversationUnit(sunk, [0, 1, 0])],
          gone: [],
        });
        const derived = yield* db.storySource.findMany({
          where: { kind: "decision" },
          orderBy: [{ storyId: "asc" }, { occurredAt: "asc" }],
        });

        expect(result.decisions).toStrictEqual({ inserted: 3, revived: 0, retired: 0 });
        expect(result.decisionStoryIds).toStrictEqual(["launch"]);
        expect(derived).toMatchObject([
          {
            storyId: "launch",
            decisionId: earlier,
            sourceKey: decisionSourceKey(earlier),
            assignedBy: "machine",
            assignedRule: "derived",
            state: "active",
            gateKind: "circle",
            gateKey: gate,
            gateTeamId: ALL_HANDS_TEAM_ID,
            momentKind: "decision",
            momentTitle: "Price the pilot monthly",
            occurredAt: ASSIGN_AT,
          },
          {
            storyId: "launch",
            decisionId: current,
            sourceKey: decisionSourceKey(current),
            gateKey: gate,
            momentTitle: "Ship the pricing page on Friday",
            occurredAt: ASSIGN_LATER,
          },
          {
            storyId: "sink",
            decisionId: absorbed,
            assignedRule: "derived",
            state: "active",
            gateKind: "story",
            momentTitle: "Skip the office move",
          },
        ]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a removed Decision removed and revives a gone one for a kept conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const removed = yield* publishDecision({
          postId: post,
          title: "Drop the annual plan",
          createdAt: ASSIGN_AT,
        });
        const gone = yield* publishDecision({
          postId: post,
          title: "Pause the pilot",
          createdAt: ASSIGN_AT,
        });
        const fresh = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_LATER,
        });

        yield* seedStory("launch");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: post, state: "active" }),
            decisionRow({ storyId: "launch", decisionId: removed, state: "removed" }),
            decisionRow({ storyId: "launch", decisionId: gone, state: "gone" }),
          ],
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [conversationUnit(post, [1, 0, 0])],
          gone: [],
        });
        const rows = yield* db.storySource.findMany({
          where: { storyId: "launch", kind: "decision" },
          select: { decisionId: true, state: true, momentTitle: true, stateChangedAt: true },
        });
        const rowFor = (decisionId: string) =>
          Array.findFirst(rows, (row) => row.decisionId === decisionId).pipe(Option.getOrThrow);

        expect(result.decisions).toStrictEqual({ inserted: 1, revived: 1, retired: 0 });
        expect(result.decisionStoryIds).toStrictEqual(["launch"]);
        expect(rows).toHaveLength(3);
        expect(rowFor(removed)).toMatchObject({ state: "removed", momentTitle: null });
        expect(rowFor(gone)).toMatchObject({ state: "active", momentTitle: "Pause the pilot" });
        expect(rowFor(gone).stateChangedAt).not.toBeNull();
        expect(rowFor(fresh)).toMatchObject({
          state: "active",
          momentTitle: "Ship the pricing page on Friday",
        });
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a derived Decision's stored gate and asks regate when its conversation narrows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const decided = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_AT,
        });

        yield* seedStory("launch");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: post, state: "active" }),
            {
              ...decisionRow({ storyId: "launch", decisionId: decided, state: "active" }),
              momentKind: "decision",
              momentTitle: "Ship the pricing page on Friday",
            },
          ],
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [
            {
              ...conversationUnit(post, [1, 0, 0]),
              gate: Option.some(circleStoryGate(ALL_HANDS_TEAM_ID)),
            },
          ],
          gone: [],
        });
        const derived = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "launch", sourceKey: decisionSourceKey(decided) },
        });

        expect(derived).toMatchObject({ gateKind: "story", gateKey: "story", state: "active" });
        expect(result.regates).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
          },
        ]);
        expect(yield* requestedRegates).toStrictEqual(result.regates);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "retitles a derived Decision only on rows held under its conversation's current gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const decided = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Monday",
          createdAt: ASSIGN_AT,
        });
        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);
        const titled = {
          momentKind: "decision" as const,
          momentTitle: "Ship the pricing page on Friday",
        };

        yield* Effect.forEach(["narrow", "revived", "wide"], (storyId) => seedStory(storyId));
        yield* db.storySource.createMany({
          data: [
            {
              ...postRow({ storyId: "narrow", postId: post, state: "active" }),
              ...gateColumns(gate),
            },
            {
              ...decisionRow({ storyId: "narrow", decisionId: decided, state: "active" }),
              ...gateColumns(gate),
              ...titled,
            },
            postRow({ storyId: "revived", postId: post, state: "active" }),
            {
              ...decisionRow({ storyId: "revived", decisionId: decided, state: "gone" }),
              ...titled,
            },
            postRow({ storyId: "wide", postId: post, state: "active" }),
            {
              ...decisionRow({ storyId: "wide", decisionId: decided, state: "active" }),
              ...titled,
            },
          ],
        });

        yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [{ ...conversationUnit(post, [1, 0, 0]), gate: Option.some(gate) }],
          gone: [],
        });

        const rows = yield* db.storySource.findMany({
          where: { kind: "decision" },
          orderBy: { storyId: "asc" },
          select: { storyId: true, state: true, gateKey: true, momentTitle: true },
        });

        expect(rows).toStrictEqual([
          {
            storyId: "narrow",
            state: "active",
            gateKey: gate,
            momentTitle: "Ship the pricing page on Monday",
          },
          {
            storyId: "revived",
            state: "active",
            gateKey: "story",
            momentTitle: "Ship the pricing page on Friday",
          },
          {
            storyId: "wide",
            state: "active",
            gateKey: "story",
            momentTitle: "Ship the pricing page on Friday",
          },
        ]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "retires derived Decisions where their conversation goes gone or was removed, never under a person's row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const derived = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_AT,
        });
        const added = yield* publishDecision({
          postId: post,
          title: "Price the pilot monthly",
          createdAt: ASSIGN_AT,
        });

        yield* seedStory("launch");
        yield* seedStory("office");
        yield* seedStory("roadmap");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: post, state: "active", assignedBy: "machine" }),
            decisionRow({ storyId: "launch", decisionId: derived, state: "active" }),
            decisionRow({
              storyId: "launch",
              decisionId: added,
              state: "active",
              assignedRule: "person",
            }),
            postRow({ storyId: "office", postId: post, state: "removed" }),
            decisionRow({ storyId: "office", decisionId: derived, state: "active" }),
            postRow({ storyId: "roadmap", postId: post, state: "active" }),
            decisionRow({ storyId: "roadmap", decisionId: derived, state: "active" }),
          ],
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [],
          gone: [conversationUnitKey(post)],
        });
        const states = yield* db.storySource.findMany({
          where: { storyId: { in: ["launch", "office", "roadmap"] } },
          orderBy: [{ storyId: "asc" }, { sourceKey: "asc" }],
          select: { storyId: true, sourceKey: true, state: true },
        });

        expect(result.gone).toBe(1);
        expect(result.decisions.retired).toBe(2);
        expect(states).toStrictEqual(
          Array.sort(
            [
              { storyId: "launch", sourceKey: conversationUnitKey(post), state: "gone" },
              { storyId: "launch", sourceKey: decisionSourceKey(derived), state: "gone" },
              { storyId: "launch", sourceKey: decisionSourceKey(added), state: "active" },
              { storyId: "office", sourceKey: conversationUnitKey(post), state: "removed" },
              { storyId: "office", sourceKey: decisionSourceKey(derived), state: "gone" },
              { storyId: "roadmap", sourceKey: conversationUnitKey(post), state: "active" },
              { storyId: "roadmap", sourceKey: decisionSourceKey(derived), state: "active" },
            ],
            Order.struct({ storyId: Order.string, sourceKey: Order.string }),
          ),
        );
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "retires a removed Decision's derived rows and never derives it for a new holder",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const kept = yield* publishDecision({
          postId: post,
          title: "Price the pilot monthly",
          createdAt: ASSIGN_AT,
        });
        const dropped = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_LATER,
        });

        yield* db.teamMessageBoardPost.update({
          where: { id: post },
          data: { currentDecisionId: null, latestDecisionRunId: null },
        });
        yield* seedStory("launch");
        yield* seedStory("pricing");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: post, state: "active", assignedBy: "machine" }),
            decisionRow({ storyId: "launch", decisionId: kept, state: "active" }),
            decisionRow({ storyId: "launch", decisionId: dropped, state: "active" }),
          ],
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: conversationUnit(post, [1, 0, 0]),
              storyId: "pricing",
              rule: "similar",
              score: 0.8,
            },
          ],
          refreshed: [conversationUnit(post, [1, 0, 0])],
          gone: [],
        });
        const rows = yield* db.storySource.findMany({
          where: { kind: "decision" },
          orderBy: [{ storyId: "asc" }, { sourceKey: "asc" }],
          select: { storyId: true, decisionId: true, state: true },
        });

        expect(result.decisions).toStrictEqual({ inserted: 1, revived: 0, retired: 1 });
        expect(result.decisionStoryIds).toStrictEqual(["pricing"]);
        expect(
          Array.sort(rows, Order.struct({ storyId: Order.string, state: Order.string })),
        ).toStrictEqual([
          { storyId: "launch", decisionId: kept, state: "active" },
          { storyId: "launch", decisionId: dropped, state: "gone" },
          { storyId: "pricing", decisionId: kept, state: "active" },
        ]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "retires derived Decisions from a story a person removed the conversation from",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const decided = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_AT,
        });

        yield* seedStory("launch");
        yield* seedStory("billing");
        yield* db.storySource.createMany({
          data: [
            postRow({ storyId: "launch", postId: post, state: "removed" }),
            decisionRow({ storyId: "launch", decisionId: decided, state: "active" }),
            postRow({ storyId: "billing", postId: post, state: "active", assignedBy: "machine" }),
            decisionRow({ storyId: "billing", decisionId: decided, state: "active" }),
          ],
        });

        const result = yield* applyCascade({
          organizationId: REINTERSECT_ORG_ID,
          assignments: [],
          refreshed: [conversationUnit(post, [1, 0, 0])],
          gone: [],
        });
        const rows = yield* db.storySource.findMany({
          where: { kind: "decision" },
          orderBy: { storyId: "asc" },
          select: { storyId: true, state: true },
        });

        expect(result.decisions).toStrictEqual({ inserted: 0, revived: 0, retired: 1 });
        expect(rows).toStrictEqual([
          { storyId: "billing", state: "active" },
          { storyId: "launch", state: "gone" },
        ]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});

describe("writeCascade retried after a partial apply", () => {
  it.effect(
    "ends where one clean run ends: the profile folds once, the Decision lands and regate still narrows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [joining, returning] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const decided = yield* publishDecision({
          postId: joining,
          title: "Ship the pricing page on Friday",
          createdAt: ASSIGN_AT,
        });
        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);

        yield* seedStory("launch");
        yield* db.storySource.create({
          data: postRow({
            storyId: "launch",
            postId: returning,
            state: "gone",
            assignedBy: "machine",
          }),
        });
        yield* db.storyThemeProfile.create({
          data: { storyId: "launch", centroid: [1, 0, 0], unitCount: 1 },
        });

        const options = {
          organizationId: REINTERSECT_ORG_ID,
          assignments: [
            {
              unit: conversationUnit(joining, [0, 1, 0]),
              storyId: "launch",
              rule: "similar",
              score: 0.8,
            },
            {
              unit: { ...conversationUnit(returning, [0, 0, 1]), gate: Option.some(gate) },
              storyId: "launch",
              rule: "judge",
              score: 0.7,
            },
          ],
          refreshed: [],
          gone: [],
        } satisfies ApplyCascadeOptions;

        const crashed = yield* Effect.exit(
          writeCascade(options).pipe(
            Effect.provideService(PrismaService, crashingBeforeDecisions(db)),
          ),
        );
        const partial = yield* rowsOf("launch");
        const retried = yield* writeCascade(options);
        const rows = yield* rowsOf("launch");
        const rowFor = (sourceKey: string) =>
          Array.findFirst(rows, (row) => row.sourceKey === sourceKey).pipe(Option.getOrThrow);

        expect(Exit.isFailure(crashed)).toBe(true);
        expect(Array.map(partial, ({ kind, state }) => ({ kind, state }))).toStrictEqual([
          { kind: "conversation", state: "active" },
          { kind: "conversation", state: "active" },
        ]);
        expect(rows).toHaveLength(3);
        expect(rowFor(conversationUnitKey(joining))).toMatchObject({
          state: "active",
          assignedBy: "machine",
          assignedRule: "similar",
          score: 0.8,
          lastActivityAt: ASSIGN_LATER,
        });
        expect(rowFor(conversationUnitKey(returning))).toMatchObject({
          state: "active",
          assignedRule: "judge",
          score: 0.7,
          gateKey: "story",
          lastActivityAt: ASSIGN_LATER,
        });
        expect(rowFor(decisionSourceKey(decided))).toMatchObject({
          state: "active",
          assignedRule: "derived",
          momentKind: "decision",
          momentTitle: "Ship the pricing page on Friday",
        });
        expect(yield* profileOf("launch")).toStrictEqual({ centroid: [0.5, 0.5, 0], unitCount: 2 });
        expect(retried.regates).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
          },
        ]);
      }).pipe(Effect.provide(ApplyTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
