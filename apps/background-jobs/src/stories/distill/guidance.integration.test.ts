import type { StoryTaskLogRow } from "#stories/task/types";
import type { DistillStory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, STORY_UNGATED_KEY, StoryAudience } from "@reintersect/effect/schema";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { STORY_GUIDANCE_BACKOFF_BASE } from "./contract.ts";
import { distillGuidance } from "./guidance.ts";

const STORY_ID = "distill-guidance";

const story: DistillStory = {
  organizationId: REINTERSECT_ORG_ID,
  storyId: STORY_ID,
  audience: StoryAudience.Workspace(),
  title: "Mobile app",
  circleId: Option.none(),
};

const PERSON_LINE = "Keep pricing out of Now.";

const seedSheet = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedStory(STORY_ID);
  yield* db.storyGuidance.createMany({
    data: [
      {
        id: "line-person",
        storyId: STORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        kind: "instruction",
        text: PERSON_LINE,
        authorKind: "person",
        authorMemberId: BRUNO_MEMBER_ID,
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: "line-agent",
        storyId: STORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        kind: "instruction",
        text: "Call the customer by its codename.",
        authorKind: "agent",
        createdAt: new Date("2026-10-02T00:00:00.000Z"),
      },
    ],
  });
  yield* db.storySteer.createMany({
    data: Array.map(["s1", "s2", "s3"], (key, index) => ({
      id: `steer-${key}`,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "edit" as const,
      memberId: FABIA_MEMBER_ID,
      beforeText: "The codename shipped.",
      afterText: "Acme shipped.",
      createdAt: new Date(`2026-10-2${index}T00:00:00.000Z`),
    })),
  });
});

const PERSON_EDIT = {
  keep: [],
  update: [{ id: "g1", text: "Pricing can go in Now.", steerIds: ["s1"] }],
  add: [{ kind: "instruction", text: "Lead with the launch date.", steerIds: [] }],
  retire: [],
  memoryFacts: [],
};

const FIXED = {
  keep: ["g1"],
  update: [{ id: "g2", text: "Call the customer Acme.", steerIds: ["s1"] }],
  add: [{ kind: "fact", text: "Fabia owns the Acme rollout.", steerIds: ["s2"] }],
  retire: [],
  memoryFacts: [{ steerId: "s3", text: "Acme is the customer behind the mobile app." }],
};

const memoryJobs = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.filter(jobs, ({ jobId }) => jobId === "record-story-memory"),
  ),
);

const sheetAndSteers = Effect.flatMap(PrismaService, (db) =>
  Effect.all({
    lines: db.storyGuidance.findMany({
      where: { storyId: STORY_ID, status: "active" },
      orderBy: { createdAt: "asc" },
      select: { id: true, text: true, authorKind: true, steerIds: true },
    }),
    steers: db.storySteer.findMany({
      where: { storyId: STORY_ID },
      orderBy: { createdAt: "asc" },
      select: { id: true, distilledAt: true, guidanceIds: true },
    }),
  }),
);

const runDistill = (replies: ReadonlyArray<unknown>, distilled: DistillStory = story) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter((_, index) =>
      openRouterAnswer(replies[Math.min(index, replies.length - 1)], 0.01),
    );

    const tally = yield* distillGuidance(distilled).pipe(
      Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    );

    return { tally, calls: openRouter.requests.length, rows: yield* log.rows };
  });

const GuidanceTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  BackgroundJobsTestLayer,
  RedisTestLayer,
);

describe("distillGuidance", () => {
  it.effect(
    "turns steers into agent lines, never touches a person's line and keeps every steer",
    () =>
      Effect.gen(function* () {
        yield* seedSheet;

        const first = yield* runDistill([PERSON_EDIT, FIXED]);
        const { lines, steers } = yield* sheetAndSteers;
        const added = Option.getOrThrow(Array.last(lines));

        expect(first.calls).toBe(2);
        expect(first.tally).toStrictEqual({
          added: 1,
          updated: 1,
          retired: 0,
          steersDistilled: 3,
          costUsd: 0.02,
        });
        expect(Array.map(first.rows, ({ outcome }) => outcome)).toStrictEqual([
          "problems",
          "accepted",
        ]);
        expect(lines).toStrictEqual([
          { id: "line-person", text: PERSON_LINE, authorKind: "person", steerIds: [] },
          {
            id: "line-agent",
            text: "Call the customer Acme.",
            authorKind: "agent",
            steerIds: ["steer-s1"],
          },
          {
            id: added.id,
            text: "Fabia owns the Acme rollout.",
            authorKind: "agent",
            steerIds: ["steer-s2"],
          },
        ]);
        expect(Array.map(steers, ({ id, guidanceIds }) => ({ id, guidanceIds }))).toStrictEqual([
          { id: "steer-s1", guidanceIds: ["line-agent"] },
          { id: "steer-s2", guidanceIds: [added.id] },
          { id: "steer-s3", guidanceIds: [] },
        ]);
        expect(Array.every(steers, ({ distilledAt }) => distilledAt !== null)).toBe(true);
        expect(Array.map(yield* memoryJobs, ({ payload }) => payload)).toStrictEqual([
          expect.objectContaining({ steerId: "steer-s3" }),
        ]);

        const second = yield* runDistill([FIXED]);

        expect(second.calls).toBe(0);
        expect((yield* sheetAndSteers).steers.length).toBe(3);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves the steers undistilled when the answer stays wrong after its repair",
    () =>
      Effect.gen(function* () {
        yield* seedSheet;

        const run = yield* runDistill([PERSON_EDIT, PERSON_EDIT]);
        const { lines, steers } = yield* sheetAndSteers;

        expect(run.calls).toBe(2);
        expect(run.tally.steersDistilled).toBe(0);
        expect(Array.map(lines, ({ text }) => text)).toStrictEqual([
          PERSON_LINE,
          "Call the customer by its codename.",
        ]);
        expect(Array.map(steers, ({ distilledAt }) => distilledAt)).toStrictEqual([
          null,
          null,
          null,
        ]);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "backs off a gate whose answers keep failing instead of calling again for every steer",
    () =>
      Effect.gen(function* () {
        yield* seedSheet;

        const failed = yield* runDistill([PERSON_EDIT, PERSON_EDIT]);
        const waiting = yield* runDistill([FIXED]);

        yield* TestClock.adjust(STORY_GUIDANCE_BACKOFF_BASE);

        const retried = yield* runDistill([FIXED]);

        expect(failed.calls).toBe(2);
        expect(waiting.calls).toBe(0);
        expect(waiting.tally.steersDistilled).toBe(0);
        expect(retried.calls).toBe(1);
        expect(retried.tally.steersDistilled).toBe(3);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "waits twice as long after a second failure in a row",
    () =>
      Effect.gen(function* () {
        yield* seedSheet;

        yield* runDistill([PERSON_EDIT, PERSON_EDIT]);
        yield* TestClock.adjust(STORY_GUIDANCE_BACKOFF_BASE);
        yield* runDistill([PERSON_EDIT, PERSON_EDIT]);
        yield* TestClock.adjust(STORY_GUIDANCE_BACKOFF_BASE);

        const early = yield* runDistill([FIXED]);

        yield* TestClock.adjust(STORY_GUIDANCE_BACKOFF_BASE);

        const due = yield* runDistill([FIXED]);

        expect(early.calls).toBe(0);
        expect(due.calls).toBe(1);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});

const EMPTY_SHEET = { keep: [], update: [], add: [], retire: [], memoryFacts: [] };

const CIRCLE_GATE = circleStoryGate(ALL_HANDS_TEAM_ID);

const seedSteer = (id: string, gateKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySteer.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        storyId: STORY_ID,
        kind: "edit",
        memberId: FABIA_MEMBER_ID,
        gateKey,
        beforeText: "The codename shipped.",
        afterText: "Acme shipped.",
        createdAt: new Date("2026-10-20T00:00:00.000Z"),
      },
    }),
  );

const loggedInputs = (rows: ReadonlyArray<StoryTaskLogRow>) =>
  Array.map(rows, ({ input, output }) => [Option.isSome(input), Option.isSome(output)]);

describe("distillGuidance privacy", () => {
  it.effect(
    "keeps a gated gate's steers out of the task log and logs the open gate",
    () =>
      Effect.gen(function* () {
        yield* seedStory(STORY_ID);
        yield* seedSteer("steer-open", STORY_UNGATED_KEY);
        yield* seedSteer("steer-circle", CIRCLE_GATE);

        const { calls, rows } = yield* runDistill([EMPTY_SHEET]);

        expect(calls).toBe(2);
        expect(loggedInputs(rows)).toStrictEqual([
          [false, false],
          [true, true],
        ]);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a circle story's own guidance out of the task log",
    () =>
      Effect.gen(function* () {
        yield* seedStory(STORY_ID, { audienceKind: "circle", audienceTeamId: ALL_HANDS_TEAM_ID });
        yield* seedSteer("steer-open", STORY_UNGATED_KEY);

        const { calls, rows } = yield* runDistill([EMPTY_SHEET], {
          ...story,
          audience: StoryAudience.Gated({ gate: CIRCLE_GATE }),
          circleId: Option.some(ALL_HANDS_TEAM_ID),
        });

        expect(calls).toBe(1);
        expect(loggedInputs(rows)).toStrictEqual([[false, false]]);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});

const memoryOf = (sourceKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "workspace",
        scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
        kind: "knowledge",
        text: "Ben runs the Acme rollout.",
        contentHash: sourceKey,
        provenance: {
          create: [
            {
              sourceKind: "storyEdit",
              sourceKey,
              storyId: STORY_ID,
              storySteerId: "steer-old",
              observedAt: new Date("2026-10-03T00:00:00.000Z"),
            },
          ],
        },
      },
      select: { id: true },
    }),
  );

const seedFact = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedStory(STORY_ID);
  yield* db.storyGuidance.create({
    data: {
      id: "line-fact",
      storyId: STORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      kind: "fact",
      text: "Ben runs the Acme rollout.",
      authorKind: "agent",
      steerIds: ["steer-old"],
      assertedAt: new Date("2026-10-05T00:00:00.000Z"),
      createdAt: new Date("2026-10-05T00:00:00.000Z"),
    },
  });
  yield* db.storySteer.createMany({
    data: [
      {
        id: "steer-old",
        organizationId: REINTERSECT_ORG_ID,
        storyId: STORY_ID,
        kind: "edit",
        afterText: "Ben runs the Acme rollout.",
        createdAt: new Date("2026-10-05T00:00:00.000Z"),
        distilledAt: new Date("2026-10-06T00:00:00.000Z"),
      },
      ...Array.map(["s1", "s2"], (key, index) => ({
        id: `steer-${key}`,
        organizationId: REINTERSECT_ORG_ID,
        storyId: STORY_ID,
        kind: "edit" as const,
        memberId: FABIA_MEMBER_ID,
        beforeText: "Ben runs the Acme rollout.",
        afterText: "Fabia runs the Acme rollout.",
        createdAt: new Date(`2026-10-2${index}T00:00:00.000Z`),
      })),
    ],
  });

  return {
    distilled: yield* memoryOf("storyEdit:steer-old:4f1c9a2b7d3e8f60"),
    steerOnly: yield* memoryOf("storyEdit:steer-old"),
  };
});

const retractions = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === "retract-memories"),
      ({ payload }) => payload,
    ),
  ),
);

const NOTHING_ELSE = { keep: [], add: [], memoryFacts: [] };

describe("distillGuidance and fact memories", () => {
  it.effect(
    "retracts the memories distill wrote for a fact line it retires, and only those",
    () =>
      Effect.gen(function* () {
        const { distilled } = yield* seedFact;

        yield* runDistill([
          { ...NOTHING_ELSE, update: [], retire: [{ id: "g1", reason: "superseded" }] },
        ]);

        expect(yield* retractions).toStrictEqual([
          { organizationId: REINTERSECT_ORG_ID, memoryIds: [distilled.id] },
        ]);
        expect(yield* memoryJobs).toStrictEqual([]);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "replaces those memories with the new text when a newer steer rewrites the fact",
    () =>
      Effect.gen(function* () {
        const { distilled } = yield* seedFact;

        yield* runDistill([
          {
            ...NOTHING_ELSE,
            update: [{ id: "g1", text: "Fabia runs the Acme rollout.", steerIds: ["s2"] }],
            retire: [],
          },
        ]);

        expect(yield* retractions).toStrictEqual([
          { organizationId: REINTERSECT_ORG_ID, memoryIds: [distilled.id] },
        ]);
        expect(Array.map(yield* memoryJobs, ({ payload }) => payload)).toStrictEqual([
          expect.objectContaining({ steerId: "steer-s2", text: "Fabia runs the Acme rollout." }),
        ]);
      }).pipe(Effect.provide(GuidanceTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
