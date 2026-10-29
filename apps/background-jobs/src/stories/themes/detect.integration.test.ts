import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type { StoryThemeJudgeCluster } from "#stories/themes/judgeSchemas";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, STORY_UNGATED_KEY, type StoryGate } from "@reintersect/effect/schema";
import { AiObservabilityDisabled, AnalyticsService } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Order, Ref, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "#stories/regate/contract";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  openRouterError,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { STORY_THEME_MAX_CLUSTERS } from "#stories/themes/judgePrompt";
import { conversationUnitKey, STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { runThemeDetection } from "./detect.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const NOW = new Date("2026-10-24T03:00:00.000Z");

const STARTED = new Date("2026-10-05T09:00:00.000Z");

const LATER = new Date("2026-10-14T09:00:00.000Z");

const CIRCLE = circleStoryGate(PRIVATE_CIRCLE_ID);

const DetectTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  BackgroundJobsTestLayer,
  RedisTestLayer,
);

const axis = (index: number) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (position) => (position === index ? 1 : 0));

interface CapturedEvent {
  readonly subject: unknown;
  readonly event: string;
  readonly properties: unknown;
}

interface UnitSeedOptions {
  readonly vector: ReadonlyArray<number>;
  readonly count: number;
  readonly gate?: StoryGate;
}

const seedRoomUnits = ({ vector, count, gate }: UnitSeedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const postIds = yield* Effect.all(
      Array.makeBy(count, () => seedConversation(ALL_HANDS_TEAM_ID)),
    );

    yield* db.storyUnit.createMany({
      data: Array.map(postIds, (postId) => ({
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation" as const,
        sourceKey: conversationUnitKey(postId),
        sourceId: postId,
        gateKey: gate ?? STORY_UNGATED_KEY,
        roomKey: gate ?? STORY_UNIT_WORKSPACE_ROOM,
        eligible: true,
        textHash: `hash-${postId}`,
        embedding: [...vector],
        embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
        startedAt: STARTED,
        lastActivityAt: LATER,
        participantIds: [BRUNO_MEMBER_ID],
      })),
    });

    return Array.map(postIds, conversationUnitKey);
  });

interface StorySeedOptions {
  readonly title: string;
  readonly centroid?: ReadonlyArray<number>;
  readonly dismissed?: boolean;
  readonly teamId?: string;
  readonly createdByKind?: "agent" | "person";
}

const seedStory = ({
  title,
  centroid,
  dismissed = false,
  teamId,
  createdByKind = "agent",
}: StorySeedOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: teamId === undefined ? "workspace" : "circle",
        audienceTeamId: teamId ?? null,
        title,
        createdByKind,
        dismissedAt: dismissed ? NOW : null,
        ...(centroid === undefined
          ? {}
          : { themeProfile: { create: { centroid: [...centroid], unitCount: 2 } } }),
      },
      select: { id: true },
    }),
  );

interface SourceSeedOptions {
  readonly storyId: string;
  readonly unitKey: string;
  readonly state: "active" | "removed" | "gone";
}

const seedSource = ({ storyId, unitKey, state }: SourceSeedOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey: unitKey,
        postId: unitKey.slice("conv:".length),
        ...gateColumns(null),
        assignedBy: "machine",
        assignedRule: "cluster",
        state,
        occurredAt: STARTED,
        lastActivityAt: LATER,
      },
    }),
  );

const judged = (
  patch: Partial<StoryThemeJudgeCluster> & Pick<StoryThemeJudgeCluster, "cluster">,
) => ({
  verdict: "new_story" as const,
  story: null,
  title: null,
  emoji: null,
  longRunning: 0.8,
  confidence: 0.9,
  outliers: [],
  splitInto: [],
  reason: "The same work across two weeks.",
  ...patch,
});

const isSameRunCheck = (request: OpenRouterRequest) =>
  JSON.stringify(request.messages).includes("<creations>");

const NO_DUPLICATES = { groups: [] };

const answering =
  (...clusters: ReadonlyArray<ReturnType<typeof judged>>) =>
  (request: OpenRouterRequest) =>
    isSameRunCheck(request)
      ? openRouterAnswer(NO_DUPLICATES, 0.1)
      : openRouterAnswer({ clusters, mergeHints: [] }, 0.1);

const answeringBatches =
  (...batches: ReadonlyArray<ReadonlyArray<ReturnType<typeof judged>>>) =>
  (request: OpenRouterRequest, index: number) =>
    isSameRunCheck(request)
      ? openRouterAnswer(NO_DUPLICATES, 0.1)
      : openRouterAnswer({ clusters: batches[index] ?? [], mergeHints: [] }, 0.1);

interface SameRunReplyOptions {
  readonly clusters: ReadonlyArray<ReturnType<typeof judged>>;
  readonly check: () => Response;
}

const SAME_THEME = "Positioning and the messaging that carries it are one theme.";

const POSITIONING_CLUSTERS = [
  judged({ cluster: "c1", title: "Work communication positioning", emoji: "📣" }),
  judged({ cluster: "c2", title: "Growth messaging and positioning", emoji: "🎯" }),
];

const answeringSameRun =
  ({ clusters, check }: SameRunReplyOptions) =>
  (request: OpenRouterRequest) =>
    isSameRunCheck(request) ? check() : openRouterAnswer({ clusters, mergeHints: [] }, 0.5);

const groupedAt = (confidence: number) => () =>
  openRouterAnswer(
    { groups: [{ members: ["n1", "n2"], keep: "n2", confidence, reason: SAME_THEME }] },
    0.25,
  );

const PILOT_NAMES = ["Atlas", "Birch", "Cedar", "Delta", "Ember", "Fjord", "Grove", "Harbor"];

const FERNHILL_FIRST_BATCH = [
  judged({ cluster: "c1", title: "Fernhill pilot", emoji: "🤝" }),
  ...Array.makeBy(STORY_THEME_MAX_CLUSTERS - 1, (index) =>
    judged({ cluster: `c${index + 2}`, verdict: "one_off", longRunning: 0.1 }),
  ),
];

interface KeyedSource {
  readonly sourceKey: string;
}

const seedThemeGroups = (groups: number) =>
  Effect.map(
    Effect.forEach(Array.range(0, groups - 1), (index) =>
      seedRoomUnits({ vector: axis(index), count: 3 }),
    ),
    (keys) => Array.flatten(keys),
  );

const sortedKeys = (sources: ReadonlyArray<KeyedSource>) =>
  Array.sort(
    Array.map(sources, ({ sourceKey }) => sourceKey),
    Order.string,
  );

const makeHarness = (reply: (request: OpenRouterRequest, index: number) => Response) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const collab = yield* makeStoryCollabClientMemory;
    const captured = yield* Ref.make<ReadonlyArray<CapturedEvent>>([]);
    const openRouter = scriptedOpenRouter(reply);

    const analytics = Layer.succeed(AnalyticsService, {
      forAgent: (subject: unknown) => ({
        capture: (event: string, properties: unknown) =>
          Ref.update(captured, Array.append({ subject, event, properties })),
      }),
    } as never);

    return {
      collab,
      requests: openRouter.requests,
      events: Ref.get(captured),
      layer: Layer.mergeAll(
        log.layer,
        collab.layer,
        openRouter.layer,
        analytics,
        AiObservabilityDisabled,
      ),
    };
  });

type Harness = Effect.Effect.Success<ReturnType<typeof makeHarness>>;

interface DetectOptions {
  readonly harness: Harness;
  readonly roomKey?: string;
  readonly rejudge?: ReadonlyArray<string>;
}

const detect = ({ harness, roomKey = STORY_UNIT_WORKSPACE_ROOM, rejudge = [] }: DetectOptions) =>
  runThemeDetection({
    organizationId: REINTERSECT_ORG_ID,
    roomKey,
    trigger: "nightly",
    rejudge,
  }).pipe(
    Effect.provide(harness.layer),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

const NOTHING = {
  createdStoryIds: [],
  joined: 0,
  absorbed: 0,
  oneOff: 0,
  smallTalk: 0,
  promoted: 0,
  costUsd: null,
  windowSignals: [],
};

const agentStories = Effect.flatMap(PrismaService, (db) =>
  db.story.findMany({
    where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" },
    orderBy: { title: "asc" },
    select: { id: true, title: true, emoji: true, sources: { select: { sourceKey: true } } },
  }),
);

const unitStamps = (unitKeys: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyUnit.findMany({
      where: { sourceKey: { in: [...unitKeys] } },
      orderBy: { sourceKey: "asc" },
      select: { sourceKey: true, verdict: true, judgedAt: true },
    }),
  );

describe("runThemeDetection", () => {
  it.effect(
    "creates a story from a new long-running cluster",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", title: "Digest windows", emoji: "📬" })),
        );

        const result = yield* detect({ harness });

        const stories = yield* db.story.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" },
          select: { id: true, title: true, emoji: true, audienceKind: true, sources: true },
        });
        const events = yield* harness.events;

        expect(stories).toHaveLength(1);
        expect(stories[0]).toMatchObject({
          title: "Digest windows",
          emoji: "📬",
          audienceKind: "workspace",
        });
        expect(
          Array.sort(
            Array.map(stories[0].sources, ({ sourceKey }) => sourceKey),
            Order.string,
          ),
        ).toStrictEqual(Array.sort(unitKeys, Order.string));
        expect(result).toStrictEqual({
          ...NOTHING,
          createdStoryIds: [stories[0].id],
          costUsd: 0.1,
          windowSignals: [{ storyId: stories[0].id, urgency: "urgent" }],
        });
        expect(harness.requests).toHaveLength(1);
        expect(Array.map(events, ({ event }) => event)).toStrictEqual([
          "story_created",
          "story_detection_ran",
        ]);
        expect(events[1]).toMatchObject({
          properties: {
            room_kind: "workspace",
            units: 3,
            clusters: 1,
            created: 1,
            joined: 0,
            one_off: 0,
            judge_calls: 1,
            cost_usd: 0.1,
          },
        });
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "absorbs a cluster close to a dismissed story without asking the judge",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const dismissed = yield* seedStory({
          title: "Digest windows",
          centroid: axis(0),
          dismissed: true,
        });
        const harness = yield* makeHarness(answering());

        const result = yield* detect({ harness });

        const sources = yield* db.storySource.findMany({
          where: { storyId: dismissed.id },
          select: { sourceKey: true, assignedRule: true, state: true },
        });
        const created = yield* db.story.count({
          where: { organizationId: REINTERSECT_ORG_ID, dismissedAt: null },
        });

        expect(result).toStrictEqual({ ...NOTHING, absorbed: 1 });
        expect(harness.requests).toHaveLength(0);
        expect(created).toBe(0);
        expect(
          Array.sort(
            Array.map(sources, ({ sourceKey }) => sourceKey),
            Order.string,
          ),
        ).toStrictEqual(Array.sort(unitKeys, Order.string));
        expect(
          Array.dedupe(Array.map(sources, ({ assignedRule, state }) => `${assignedRule}:${state}`)),
        ).toStrictEqual(["cluster:active"]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "absorbs a judged new story that reuses a dismissed story's title instead of creating it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        yield* seedRoomUnits({ vector: axis(0), count: 3 });

        const dismissed = yield* seedStory({
          title: "Digest windows",
          centroid: axis(7),
          dismissed: true,
        });
        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", title: "Digest windows", emoji: "📬" })),
        );

        const result = yield* detect({ harness });

        const titled = yield* db.story.count({
          where: { organizationId: REINTERSECT_ORG_ID, title: "Digest windows" },
        });
        const absorbed = yield* db.storySource.findMany({
          where: { storyId: dismissed.id },
          select: { assignedRule: true },
        });

        expect(harness.requests).toHaveLength(1);
        expect(result).toStrictEqual({ ...NOTHING, absorbed: 1, costUsd: 0.1 });
        expect(titled).toBe(1);
        expect(Array.map(absorbed, ({ assignedRule }) => assignedRule)).toStrictEqual([
          "judge",
          "judge",
          "judge",
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "absorbs a new story titled like a dismissed story the judge was never shown",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        yield* seedRoomUnits({ vector: axis(0), count: 3 });
        yield* Effect.forEach(["Billing cleanup", "Office move", "Hiring loop"], (title) =>
          seedStory({ title, centroid: axis(0) }),
        );

        const dismissed = yield* seedStory({
          title: "Weekly digest cadence",
          centroid: axis(7),
          dismissed: true,
        });
        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", title: "Weekly digest cadence", emoji: "📬" })),
        );

        const result = yield* detect({ harness });

        const created = yield* db.story.count({
          where: { organizationId: REINTERSECT_ORG_ID, dismissedAt: null, sources: { some: {} } },
        });
        const absorbed = yield* db.storySource.findMany({
          where: { storyId: dismissed.id },
          select: { assignedRule: true },
        });

        expect(JSON.stringify(harness.requests[0]?.messages)).not.toContain(
          "Weekly digest cadence",
        );
        expect(result).toStrictEqual({ ...NOTHING, absorbed: 1, costUsd: 0.1 });
        expect(created).toBe(0);
        expect(Array.map(absorbed, ({ assignedRule }) => assignedRule)).toStrictEqual([
          "judge",
          "judge",
          "judge",
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "records a one-off verdict and judges the cluster again only after it grows by two",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const first = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", verdict: "one_off", longRunning: 0.1 })),
        );

        const judgedOnce = yield* detect({ harness });
        const units = yield* db.storyUnit.findMany({
          where: { sourceKey: { in: [...first] } },
          select: { verdict: true, verdictUnitCount: true, judgedAt: true },
        });
        const skipped = yield* detect({ harness });

        yield* seedRoomUnits({ vector: axis(0), count: 1 });

        const grownByOne = yield* detect({ harness });

        yield* seedRoomUnits({ vector: axis(0), count: 1 });

        const grownByTwo = yield* detect({ harness });
        const stories = yield* db.story.count({ where: { organizationId: REINTERSECT_ORG_ID } });

        expect(judgedOnce).toStrictEqual({ ...NOTHING, oneOff: 1, costUsd: 0.1 });
        expect(units).toStrictEqual(
          Array.makeBy(3, () => ({ verdict: "oneOff", verdictUnitCount: 3, judgedAt: NOW })),
        );
        expect(skipped).toStrictEqual(NOTHING);
        expect(grownByOne).toStrictEqual(NOTHING);
        expect(grownByTwo).toStrictEqual({ ...NOTHING, oneOff: 1, costUsd: 0.1 });
        expect(harness.requests).toHaveLength(2);
        expect(stories).toBe(0);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "joins a live story, revives a gone unit and never re-adds one a person removed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 8 });
        const [removed, gone, fresh, ...held] = unitKeys;
        const story = yield* seedStory({ title: "Digest windows" });

        yield* Effect.forEach(
          [
            ...Array.map(held, (unitKey) => ({
              storyId: story.id,
              unitKey,
              state: "active" as const,
            })),
            { storyId: story.id, unitKey: removed, state: "removed" as const },
            { storyId: story.id, unitKey: gone, state: "gone" as const },
          ],
          seedSource,
        );

        const harness = yield* makeHarness(answering());

        const result = yield* detect({ harness });

        const sources = yield* db.storySource.findMany({
          where: { storyId: story.id },
          select: { sourceKey: true, state: true, assignedRule: true },
        });

        expect(result).toStrictEqual({
          ...NOTHING,
          joined: 1,
          windowSignals: [{ storyId: story.id, urgency: "normal" }],
        });
        expect(harness.requests).toHaveLength(0);
        expect(
          Array.findFirst(sources, ({ sourceKey }) => sourceKey === removed).pipe(
            Option.map(({ state }) => state),
          ),
        ).toStrictEqual(Option.some("removed"));
        expect(
          Array.findFirst(sources, ({ sourceKey }) => sourceKey === fresh).pipe(
            Option.map(({ state, assignedRule }) => ({ state, assignedRule })),
          ),
        ).toStrictEqual(Option.some({ state: "active", assignedRule: "cluster" }));
        expect(
          Array.findFirst(sources, ({ sourceKey }) => sourceKey === gone).pipe(
            Option.map(({ state, assignedRule }) => ({ state, assignedRule })),
          ),
        ).toStrictEqual(Option.some({ state: "active", assignedRule: "cluster" }));
        expect(sources).toHaveLength(8);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "stamps a below-threshold verdict so the next run doesn't judge the cluster again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const harness = yield* makeHarness(
          answering(
            judged({ cluster: "c1", title: "Digest windows", emoji: "📬", confidence: 0.5 }),
          ),
        );

        const first = yield* detect({ harness });
        const units = yield* db.storyUnit.findMany({
          where: { sourceKey: { in: unitKeys } },
          select: { verdict: true, verdictUnitCount: true, judgedAt: true },
        });
        const second = yield* detect({ harness });
        const stories = yield* db.story.count({ where: { organizationId: REINTERSECT_ORG_ID } });

        expect(first).toStrictEqual({ ...NOTHING, costUsd: 0.1 });
        expect(units).toStrictEqual(
          Array.makeBy(3, () => ({ verdict: null, verdictUnitCount: 3, judgedAt: NOW })),
        );
        expect(second).toStrictEqual(NOTHING);
        expect(harness.requests).toHaveLength(1);
        expect(stories).toBe(0);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "creates every story a run proposes, with no daily limit",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedThemeGroups(STORY_THEME_MAX_CLUSTERS + 1);

        const harness = yield* makeHarness(
          answeringBatches(
            Array.map(Array.take(PILOT_NAMES, STORY_THEME_MAX_CLUSTERS), (name, index) =>
              judged({ cluster: `c${index + 1}`, title: `${name} pilot`, emoji: "🧭" }),
            ),
            [judged({ cluster: "c1", title: "Iris pilot", emoji: "🧭" })],
          ),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;

        expect(stories).toHaveLength(STORY_THEME_MAX_CLUSTERS + 1);
        expect(result.createdStoryIds).toHaveLength(STORY_THEME_MAX_CLUSTERS + 1);
        expect(Array.map(stories, ({ sources }) => sources.length)).toStrictEqual(
          Array.makeBy(STORY_THEME_MAX_CLUSTERS + 1, () => 3),
        );
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "stamps only the units a one-off covers and leaves its ongoing outliers for a later run",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const harness = yield* makeHarness(
          answering(
            judged({ cluster: "c1", verdict: "one_off", longRunning: 0.1, outliers: ["u3"] }),
          ),
        );

        const result = yield* detect({ harness });

        const stamps = yield* unitStamps(unitKeys);
        const again = yield* detect({ harness });

        expect(result).toStrictEqual({ ...NOTHING, oneOff: 1, costUsd: 0.1 });
        expect(stamps).toHaveLength(3);
        expect(
          Array.map(
            Array.filter(stamps, ({ judgedAt }) => judgedAt !== null),
            ({ verdict, judgedAt }) => ({ verdict, judgedAt }),
          ),
        ).toStrictEqual(Array.makeBy(2, () => ({ verdict: "oneOff", judgedAt: NOW })));
        expect(again).toStrictEqual(NOTHING);
        expect(harness.requests).toHaveLength(1);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a strong theme the judge trimmed to two units instead of parking it",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const harness = yield* makeHarness(
          answering(
            judged({
              cluster: "c1",
              title: "Improving search",
              emoji: "🔎",
              confidence: 0.97,
              outliers: ["u3"],
            }),
          ),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;
        const placed = Array.flatMap(stories, ({ sources }) => sortedKeys(sources));
        const stamps = yield* unitStamps(
          Array.filter(unitKeys, (key) => !Array.contains(placed, key)),
        );

        expect(Array.map(stories, ({ title, emoji }) => ({ title, emoji }))).toStrictEqual([
          { title: "Improving search", emoji: "🔎" },
        ]);
        expect(placed).toHaveLength(2);
        expect(result.createdStoryIds).toStrictEqual([stories[0].id]);
        expect(stamps).toMatchObject([{ verdict: null, judgedAt: null }]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "still parks a fairly sure theme that outliers leave too small",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const harness = yield* makeHarness(
          answering(
            judged({
              cluster: "c1",
              title: "Improving queries",
              emoji: "🔎",
              confidence: 0.72,
              outliers: ["u3"],
            }),
          ),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;
        const stamps = yield* unitStamps(unitKeys);

        expect(stories).toStrictEqual([]);
        expect(result).toStrictEqual({ ...NOTHING, costUsd: 0.1 });
        expect(Array.map(stamps, ({ verdict, judgedAt }) => ({ verdict, judgedAt }))).toStrictEqual(
          Array.makeBy(3, () => ({ verdict: null, judgedAt: NOW })),
        );
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives each split its own emoji",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedRoomUnits({ vector: axis(0), count: 4 });

        const harness = yield* makeHarness(
          answering(
            judged({
              cluster: "c1",
              title: "Product positioning",
              emoji: "🎯",
              splitInto: [
                { title: "Positioning and sales", emoji: "🎯", units: ["u1", "u2"] },
                { title: "Editing and interface", emoji: "📝", units: ["u3", "u4"] },
              ],
            }),
          ),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;

        expect(Array.map(stories, ({ title, emoji }) => ({ title, emoji }))).toStrictEqual([
          { title: "Editing and interface", emoji: "📝" },
          { title: "Positioning and sales", emoji: "🎯" },
        ]);
        expect(Array.map(stories, ({ sources }) => sources.length)).toStrictEqual([2, 2]);
        expect(result.createdStoryIds).toHaveLength(2);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "creates one story with every unit when clusters in one batch share a title",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedThemeGroups(3);
        const harness = yield* makeHarness(
          answering(
            judged({ cluster: "c1", title: "Fernhill pilot", emoji: "🤝" }),
            judged({ cluster: "c2", title: "Fernhill pilot", emoji: "🤝" }),
            judged({ cluster: "c3", title: "fernhill pilot", emoji: "🚀", confidence: 0.8 }),
          ),
        );

        const result = yield* detect({ harness });

        const stories = yield* db.story.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" },
          select: { id: true, title: true, emoji: true, sources: { select: { sourceKey: true } } },
        });
        const events = yield* harness.events;

        expect(stories).toHaveLength(1);
        expect(stories[0]).toMatchObject({ title: "Fernhill pilot", emoji: "🤝" });
        expect(sortedKeys(stories[0].sources)).toStrictEqual(Array.sort(unitKeys, Order.string));
        expect(result).toStrictEqual({
          ...NOTHING,
          createdStoryIds: [stories[0].id],
          costUsd: 0.1,
          windowSignals: [{ storyId: stories[0].id, urgency: "urgent" }],
        });
        expect(Array.map(events, ({ event }) => event)).toStrictEqual([
          "story_created",
          "story_detection_ran",
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "creates one story when a later judge batch reuses a title an earlier batch proposed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedThemeGroups(STORY_THEME_MAX_CLUSTERS + 1);

        const harness = yield* makeHarness(
          answeringBatches(FERNHILL_FIRST_BATCH, [
            judged({ cluster: "c1", title: "Fernhill pilot", emoji: "🤝" }),
          ]),
        );

        const result = yield* detect({ harness });

        const stories = yield* db.story.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" },
          select: { id: true, title: true, sources: { select: { sourceKey: true } } },
        });

        expect(harness.requests).toHaveLength(2);
        expect(JSON.stringify(harness.requests[1]?.messages)).toContain("Fernhill pilot");
        expect(stories).toHaveLength(1);
        expect(stories[0].title).toBe("Fernhill pilot");
        expect(stories[0].sources).toHaveLength(6);
        expect(result).toStrictEqual({
          ...NOTHING,
          createdStoryIds: [stories[0].id],
          oneOff: STORY_THEME_MAX_CLUSTERS - 1,
          costUsd: 0.2,
          windowSignals: [{ storyId: stories[0].id, urgency: "urgent" }],
        });
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "adds a later cluster that joins an earlier batch's proposed story to that one story",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedThemeGroups(STORY_THEME_MAX_CLUSTERS + 1);

        const harness = yield* makeHarness(
          answeringBatches(FERNHILL_FIRST_BATCH, [
            judged({ cluster: "c1", verdict: "joins_story", story: "s1", confidence: 0.8 }),
          ]),
        );

        const result = yield* detect({ harness });

        const stories = yield* db.story.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" },
          select: { id: true, title: true, emoji: true },
        });
        const sources = yield* db.storySource.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
          select: { storyId: true, assignedRule: true },
        });

        expect(harness.requests).toHaveLength(2);
        expect(JSON.stringify(harness.requests[1]?.messages)).toContain("Fernhill pilot");
        expect(stories).toStrictEqual([
          { id: stories[0].id, title: "Fernhill pilot", emoji: "🤝" },
        ]);
        expect(sources).toHaveLength(6);
        expect(
          Array.dedupe(
            Array.map(sources, ({ storyId, assignedRule }) => `${storyId}:${assignedRule}`),
          ),
        ).toStrictEqual([`${stories[0].id}:cluster`]);
        expect(result).toStrictEqual({
          ...NOTHING,
          createdStoryIds: [stories[0].id],
          oneOff: STORY_THEME_MAX_CLUSTERS - 1,
          costUsd: 0.2,
          windowSignals: [{ storyId: stories[0].id, urgency: "urgent" }],
        });
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "merges clusters that share a title and creates the run's other stories beside it",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedThemeGroups(4);
        const harness = yield* makeHarness(
          answering(
            judged({ cluster: "c1", title: "Fernhill pilot", emoji: "🤝" }),
            judged({ cluster: "c2", title: "Fernhill pilot", emoji: "🤝" }),
            judged({ cluster: "c3", title: "Fernhill pilot", emoji: "🤝" }),
            judged({ cluster: "c4", title: "Onboarding emails", emoji: "📨" }),
          ),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;
        const placed = Array.flatMap(stories, ({ sources }) => sortedKeys(sources));

        expect(result.createdStoryIds).toHaveLength(2);
        expect(
          Array.map(stories, ({ title, sources }) => ({ title, sources: sources.length })),
        ).toStrictEqual([
          { title: "Fernhill pilot", sources: 9 },
          { title: "Onboarding emails", sources: 3 },
        ]);
        expect(Array.sort(placed, Order.string)).toStrictEqual(Array.sort(unitKeys, Order.string));
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "creates one story when the same-run check finds two new stories of one theme",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedThemeGroups(2);
        const harness = yield* makeHarness(
          answeringSameRun({ clusters: POSITIONING_CLUSTERS, check: groupedAt(0.9) }),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;
        const events = yield* harness.events;

        expect(Array.map(stories, ({ title, emoji }) => ({ title, emoji }))).toStrictEqual([
          { title: "Growth messaging and positioning", emoji: "🎯" },
        ]);
        expect(sortedKeys(stories[0].sources)).toStrictEqual(Array.sort(unitKeys, Order.string));
        expect(result).toStrictEqual({
          ...NOTHING,
          createdStoryIds: [stories[0].id],
          costUsd: 0.75,
          windowSignals: [{ storyId: stories[0].id, urgency: "urgent" }],
        });
        expect(harness.requests).toHaveLength(2);
        expect(JSON.stringify(harness.requests[1]?.messages)).toContain(
          "Work communication positioning",
        );
        expect(Array.map(events, ({ event }) => event)).toStrictEqual([
          "story_created",
          "story_detection_ran",
        ]);
        expect(events[1]).toMatchObject({
          properties: { created: 1, merged: 1, judge_calls: 2, cost_usd: 0.75 },
        });
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "joins a live story the same-run check says a new story repeats",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const story = yield* seedStory({ title: "Product positioning", centroid: axis(5) });
        const harness = yield* makeHarness(
          answeringSameRun({
            clusters: [judged({ cluster: "c1", title: "Positioning work", emoji: "🧭" })],
            check: () =>
              openRouterAnswer(
                {
                  groups: [
                    { members: ["n1", "s1"], keep: "s1", confidence: 0.85, reason: SAME_THEME },
                  ],
                },
                0.25,
              ),
          }),
        );

        const result = yield* detect({ harness });

        const sources = yield* db.storySource.findMany({
          where: { storyId: story.id },
          select: { sourceKey: true, assignedRule: true, state: true },
        });
        const created = yield* agentStories;
        const events = yield* harness.events;

        expect(result).toStrictEqual({
          ...NOTHING,
          joined: 1,
          costUsd: 0.75,
          windowSignals: [{ storyId: story.id, urgency: "normal" }],
        });
        expect(Array.map(created, ({ title }) => title)).toStrictEqual(["Product positioning"]);
        expect(sortedKeys(sources)).toStrictEqual(Array.sort(unitKeys, Order.string));
        expect(
          Array.dedupe(Array.map(sources, ({ assignedRule, state }) => `${assignedRule}:${state}`)),
        ).toStrictEqual(["judge:active"]);
        expect(events).toMatchObject([
          {
            event: "story_detection_ran",
            properties: { created: 0, joined: 1, merged: 1, judge_calls: 2 },
          },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "creates both stories when the same-run check is below the bar",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedThemeGroups(2);

        const harness = yield* makeHarness(
          answeringSameRun({ clusters: POSITIONING_CLUSTERS, check: groupedAt(0.6) }),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;
        const events = yield* harness.events;

        expect(Array.map(stories, ({ title }) => title)).toStrictEqual([
          "Growth messaging and positioning",
          "Work communication positioning",
        ]);
        expect(result.createdStoryIds).toHaveLength(2);
        expect(result.costUsd).toBe(0.75);
        expect(Array.filter(events, ({ event }) => event === "story_detection_ran")).toMatchObject([
          { properties: { created: 2, merged: 0, judge_calls: 2 } },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "creates the run's stories as proposed when the same-run check fails",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedThemeGroups(2);

        const harness = yield* makeHarness(
          answeringSameRun({ clusters: POSITIONING_CLUSTERS, check: () => openRouterError(400) }),
        );

        const result = yield* detect({ harness });

        const stories = yield* agentStories;
        const events = yield* harness.events;

        expect(stories).toHaveLength(2);
        expect(result.createdStoryIds).toHaveLength(2);
        expect(result.costUsd).toBe(0.5);
        expect(harness.requests).toHaveLength(2);
        expect(Array.filter(events, ({ event }) => event === "story_detection_ran")).toMatchObject([
          { properties: { created: 2, merged: 0, judge_calls: 2, cost_usd: 0.5 } },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps the room run and its placements when the theme judge fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const [fresh, ...rest] = yield* seedRoomUnits({ vector: axis(0), count: 8 });
        const held = Array.drop(rest, 2);
        const story = yield* seedStory({ title: "Digest windows" });

        yield* Effect.forEach(
          Array.map(held, (unitKey) => ({ storyId: story.id, unitKey, state: "active" as const })),
          seedSource,
        );

        const unjudged = yield* seedRoomUnits({ vector: axis(1), count: 3 });
        const harness = yield* makeHarness(
          answering(judged({ cluster: "c9", title: "Onboarding emails", emoji: "📨" })),
        );

        const result = yield* detect({ harness });

        const joined = yield* db.storySource.findFirst({
          where: { storyId: story.id, sourceKey: fresh },
          select: { state: true },
        });
        const units = yield* db.storyUnit.findMany({
          where: { sourceKey: { in: unjudged } },
          select: { judgedAt: true },
        });
        const events = yield* harness.events;

        expect(result).toStrictEqual({
          ...NOTHING,
          joined: 1,
          costUsd: 0.2,
          windowSignals: [{ storyId: story.id, urgency: "normal" }],
        });
        expect(harness.requests).toHaveLength(2);
        expect(joined).toStrictEqual({ state: "active" });
        expect(units).toStrictEqual(Array.makeBy(3, () => ({ judgedAt: null })));
        expect(events).toMatchObject([
          { event: "story_detection_ran", properties: { judge_calls: 1, cost_usd: 0.2 } },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "runs one detection at a time per room so overlapping runs create a story once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        yield* seedRoomUnits({ vector: axis(0), count: 3 });

        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", title: "Digest windows", emoji: "📬" })),
        );

        const [first, second] = yield* Effect.all([detect({ harness }), detect({ harness })], {
          concurrency: "unbounded",
        });

        const stories = yield* db.story.count({
          where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" },
        });

        expect(stories).toBe(1);
        expect(first.createdStoryIds.length + second.createdStoryIds.length).toBe(1);
        expect(harness.requests).toHaveLength(1);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "moves a private room's story into the workspace story it matches after detection",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedAccessWorld;

        const workspace = yield* seedStory({ title: "Digest windows", centroid: axis(0) });
        const circle = yield* seedStory({
          title: "Digest rollout",
          centroid: axis(0),
          teamId: PRIVATE_CIRCLE_ID,
        });
        const harness = yield* makeHarness(answering());

        yield* harness.collab.seed({
          storyId: workspace.id,
          doc: storyDocJson("Digest windows", paragraph("p1", text("Where it stands"))),
        });
        yield* harness.collab.seed({
          storyId: circle.id,
          doc: storyDocJson("Digest rollout", paragraph("p1", text("Circle notes"))),
        });

        const result = yield* detect({ harness, roomKey: CIRCLE });

        const merged = yield* db.story.findUniqueOrThrow({
          where: { id: circle.id },
          select: { mergedIntoStoryId: true },
        });
        const events = yield* harness.events;

        expect(result).toStrictEqual({
          ...NOTHING,
          promoted: 1,
          windowSignals: [{ storyId: workspace.id, urgency: "normal" }],
        });
        expect(merged.mergedIntoStoryId).toBe(workspace.id);
        expect(events).toMatchObject([
          {
            subject: { orgId: REINTERSECT_ORG_ID, circleId: PRIVATE_CIRCLE_ID },
            event: "story_detection_ran",
            properties: { room_kind: "circle", units: 0, clusters: 0, judge_calls: 0, cost_usd: 0 },
          },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "promotes only stories Reintersect created and leaves a person's private story in place",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedAccessWorld;

        const workspace = yield* seedStory({ title: "Digest windows", centroid: axis(0) });
        const machineMade = yield* seedStory({
          title: "Digest rollout",
          centroid: axis(0),
          teamId: PRIVATE_CIRCLE_ID,
        });
        const personMade = yield* seedStory({
          title: "Digest notes",
          centroid: axis(0),
          teamId: PRIVATE_CIRCLE_ID,
          createdByKind: "person",
        });
        const harness = yield* makeHarness(answering());

        yield* Effect.forEach(
          [
            { storyId: workspace.id, title: "Digest windows" },
            { storyId: machineMade.id, title: "Digest rollout" },
            { storyId: personMade.id, title: "Digest notes" },
          ],
          ({ storyId, title }) =>
            harness.collab.seed({
              storyId,
              doc: storyDocJson(title, paragraph("p1", text("Where it stands"))),
            }),
        );

        const result = yield* detect({ harness, roomKey: CIRCLE });

        const merged = yield* db.story.findMany({
          where: { id: { in: [machineMade.id, personMade.id] } },
          orderBy: { title: "asc" },
          select: { title: true, mergedIntoStoryId: true },
        });

        expect(result).toStrictEqual({
          ...NOTHING,
          promoted: 1,
          windowSignals: [{ storyId: workspace.id, urgency: "normal" }],
        });
        expect(merged).toStrictEqual([
          { title: "Digest notes", mergedIntoStoryId: null },
          { title: "Digest rollout", mergedIntoStoryId: workspace.id },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "re-judges a drifted unit a story holds and adds it to the new story without moving it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const unitKeys = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const [drifted] = unitKeys;
        const holder = yield* seedStory({ title: "Office move", centroid: axis(5) });

        yield* seedSource({ storyId: holder.id, unitKey: drifted, state: "active" });

        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", title: "Digest windows", emoji: "📬" })),
        );

        const result = yield* detect({ harness, rejudge: [drifted] });

        const created = yield* db.story.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, title: "Digest windows" },
          select: { sources: { select: { sourceKey: true, state: true } } },
        });
        const kept = yield* db.storySource.findMany({
          where: { storyId: holder.id },
          select: { sourceKey: true, state: true },
        });

        expect(result.createdStoryIds).toHaveLength(1);
        expect(harness.requests).toHaveLength(2);
        expect(Option.exists(Array.get(harness.requests, 1), isSameRunCheck)).toBe(true);
        expect(
          Array.sort(
            Array.flatMap(created, ({ sources }) =>
              Array.map(sources, ({ sourceKey }) => sourceKey),
            ),
            Order.string,
          ),
        ).toStrictEqual(Array.sort(unitKeys, Order.string));
        expect(kept).toStrictEqual([{ sourceKey: drifted, state: "active" }]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a held unit out of a new story when nothing asked for a re-judge",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const [drifted, ...free] = yield* seedRoomUnits({ vector: axis(0), count: 3 });
        const holder = yield* seedStory({ title: "Office move", centroid: axis(5) });

        yield* seedSource({ storyId: holder.id, unitKey: drifted, state: "active" });

        const harness = yield* makeHarness(
          answering(judged({ cluster: "c1", title: "Digest windows", emoji: "📬" })),
        );

        const result = yield* detect({ harness });

        const created = yield* db.story.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, title: "Digest windows" },
          select: { sources: { select: { sourceKey: true } } },
        });
        const placements = yield* db.storySource.count({ where: { sourceKey: drifted } });

        expect(result.createdStoryIds).toHaveLength(1);
        expect(
          Array.sort(
            Array.flatMap(created, ({ sources }) =>
              Array.map(sources, ({ sourceKey }) => sourceKey),
            ),
            Order.string,
          ),
        ).toStrictEqual(Array.sort(free, Order.string));
        expect(placements).toBe(1);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for a regate when a join revives a source stored wider than its unit's gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);
        const [gone, ...others] = yield* seedRoomUnits({ vector: axis(0), count: 8, gate });
        const held = Array.drop(others, 2);
        const story = yield* seedStory({ title: "Digest windows" });

        yield* Effect.forEach(
          [
            ...Array.map(held, (unitKey) => ({
              storyId: story.id,
              unitKey,
              state: "active" as const,
            })),
            { storyId: story.id, unitKey: gone, state: "gone" as const },
          ],
          seedSource,
        );

        const harness = yield* makeHarness(answering());

        const result = yield* detect({ harness, roomKey: gate });

        const revived = yield* db.storySource.findFirstOrThrow({
          where: { storyId: story.id, sourceKey: gone },
          select: { state: true, gateKey: true },
        });
        const regates = yield* scheduledStoryJobs(
          REGATE_STORY_SOURCES_JOB,
          RegateStorySourcesPayload,
        );

        expect(result).toMatchObject({ joined: 1 });
        expect(harness.requests).toHaveLength(0);
        expect(revived).toStrictEqual({ state: "active", gateKey: STORY_UNGATED_KEY });
        expect(
          Array.map(regates, ({ payload }) => ({
            organizationId: payload.organizationId,
            scope: payload.scope,
          })),
        ).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
          },
        ]);
      }).pipe(Effect.provide(DetectTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
