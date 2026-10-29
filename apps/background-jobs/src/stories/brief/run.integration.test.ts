import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type { StoryBriefPayload } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, conversationSourceKey } from "@reintersect/effect/schema";
import { AiObservabilityDisabled, AnalyticsService } from "@reintersect/effect/services";
import { gated, paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Ref, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  deactivateMember,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { markDiscordOrigin } from "#testFixtures/discordOrigin";
import { runStoryBriefJob } from "./job.ts";
import { storyBriefKey } from "./viewers.ts";

const NOW_MS = Date.parse("2026-10-24T04:05:00.000Z");

const HOUR_MS = 3_600_000;

const SECRET = "story-brief-test-secret";

const PRIVATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const LAUNCH_TITLE = "Private launch";

const CANARY = "KESTREL-7";

const INSIDER_COUNT = 2;

interface CapturedEvent {
  readonly event: string;
  readonly properties: unknown;
}

const nowRegion = (...content: ReadonlyArray<StoryNodeJson>) => [
  { type: STORY_NODE.region, attrs: { blockId: "rn", kind: "now" } } satisfies StoryNodeJson,
  paragraph("n1", ...content),
];

interface StorySeedOptions {
  readonly title: string;
  readonly hoursAgo: number;
  readonly teamId?: string;
  readonly docGates?: ReadonlyArray<StoryGate>;
}

const seedStory = ({ title, hoursAgo, teamId, docGates }: StorySeedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const story = yield* db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: teamId === undefined ? "workspace" : "circle",
        audienceTeamId: teamId ?? null,
        title,
        phase: "doing",
        createdByKind: "agent",
        whereStands: `${title} is moving.`,
        phaseChangedAt: new Date(NOW_MS - 2 * HOUR_MS),
        lastActivityAt: new Date(NOW_MS - hoursAgo * HOUR_MS),
      },
      select: { id: true },
    });

    yield* Effect.when(
      db.storyDoc.create({
        data: {
          storyId: story.id,
          secretSalt: "salt",
          lensVersion: 1,
          schemaFingerprint: "test",
          gates: { create: Array.map(docGates ?? [], (gate) => ({ gate })) },
        },
      }),
      () => docGates !== undefined,
    );

    return story.id;
  });

interface SourceSeedOptions {
  readonly storyId: string;
  readonly teamId: string;
  readonly gate: StoryGate | null;
}

const seedSource = ({ storyId, teamId, gate }: SourceSeedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const postId = yield* seedConversation(teamId);

    yield* db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey: conversationSourceKey(postId),
        postId,
        ...gateColumns(gate),
        assignedBy: "machine",
        assignedRule: "cluster",
        occurredAt: new Date(NOW_MS - 3 * HOUR_MS),
        lastActivityAt: new Date(NOW_MS - 3 * HOUR_MS),
      },
    });

    return postId;
  });

const seedWorld = Effect.gen(function* () {
  yield* seedAccessWorld;

  const pricingId = yield* seedStory({ title: "Pricing", hoursAgo: 2 });
  const launchId = yield* seedStory({
    title: LAUNCH_TITLE,
    hoursAgo: 1,
    teamId: PRIVATE_CIRCLE_ID,
  });
  const publicPostId = yield* seedSource({
    storyId: pricingId,
    teamId: PUBLIC_CIRCLE_ID,
    gate: null,
  });
  const privatePostId = yield* seedSource({
    storyId: launchId,
    teamId: PRIVATE_CIRCLE_ID,
    gate: PRIVATE,
  });

  return { pricingId, launchId, publicPostId, privatePostId };
});

const mentions = (request: OpenRouterRequest, needle: string) =>
  JSON.stringify(request.messages).includes(needle);

const makeHarness = (reply: (request: OpenRouterRequest) => Response) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const collab = yield* makeStoryCollabClientMemory;
    const captured = yield* Ref.make<ReadonlyArray<CapturedEvent>>([]);
    const openRouter = scriptedOpenRouter(reply);

    const analytics = Layer.succeed(AnalyticsService, {
      forAgent: () => ({
        capture: (event: string, properties: unknown) =>
          Ref.update(captured, Array.append({ event, properties })),
      }),
    } as never);

    return {
      collab,
      requests: openRouter.requests,
      rows: log.rows,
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

interface RunBriefOptions {
  readonly harness: Harness;
  readonly config?: ReadonlyArray<readonly [string, string]>;
  readonly keyed?: boolean;
  readonly payload?: Partial<StoryBriefPayload>;
}

const runBrief = ({ harness, config = [], keyed = true, payload = {} }: RunBriefOptions) =>
  runStoryBriefJob({
    organizationId: REINTERSECT_ORG_ID,
    trigger: "nightly",
    windowEndedAt: NOW_MS,
    ...payload,
  }).pipe(
    Effect.provide(harness.layer),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(
        new Map([...(keyed ? [["STORY_COLLAB_SERVICE_SECRET", SECRET] as const] : []), ...config]),
      ),
    ),
  );

const briefsOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberStoryBrief.findMany({
      where: { memberId },
      orderBy: { windowEndedAt: "desc" },
      select: {
        id: true,
        signatureKey: true,
        sentences: true,
        costUsd: true,
        model: true,
        copiedFromBriefId: true,
      },
    }),
  );

interface ModelSentenceSeed {
  readonly text: string;
  readonly stories: ReadonlyArray<string>;
  readonly evidence: ReadonlyArray<string>;
}

const answer = (sentences: ReadonlyArray<ModelSentenceSeed>, costUsd: number) =>
  openRouterAnswer(
    { sections: Array.isEmptyReadonlyArray(sentences) ? [] : [{ kind: "direction", sentences }] },
    costUsd,
  );

interface OlderBriefOptions {
  readonly memberId: string;
  readonly storyIds: ReadonlyArray<string>;
}

const storedSentence = (sentence: string, storyId: string) => ({
  section: "direction" as const,
  text: sentence,
  storyIds: [storyId],
  sources: [{ kind: "story" as const, id: storyId }],
  gates: [],
  accessGates: [],
});

const olderSentence = (storyId: string) => storedSentence(`Yesterday ${storyId} moved.`, storyId);

const seedOlderBrief = ({ memberId, storyIds }: OlderBriefOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberStoryBrief.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        memberId,
        signatureKey: "older",
        windowEndedAt: new Date(NOW_MS - 24 * HOUR_MS),
        status: "ready",
        sentences: Array.map(storyIds, olderSentence),
      },
      select: { id: true },
    }),
  );

const BriefTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

describe("write-story-brief", () => {
  it.effect(
    "shares one model call between readers who see the same things and keeps private stories private",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const harness = yield* makeHarness((request) =>
          mentions(request, LAUNCH_TITLE)
            ? answer(
                [
                  { text: "The launch slipped a week.", stories: ["s1"], evidence: ["e1"] },
                  { text: "Pricing settled on annual plans.", stories: ["s2"], evidence: ["e2"] },
                ],
                0.02,
              )
            : answer(
                [{ text: "Pricing settled on annual plans.", stories: ["s1"], evidence: ["e1"] }],
                0.01,
              ),
        );

        yield* harness.collab.seed({
          storyId: world.pricingId,
          doc: storyDocJson("Pricing", ...nowRegion(text("Pricing moved to annual plans."))),
        });
        yield* harness.collab.seed({
          storyId: world.launchId,
          doc: storyDocJson(LAUNCH_TITLE, ...nowRegion(text("The launch slipped a week."))),
        });
        yield* seedOlderBrief({ memberId: AUSTIN_MEMBER_ID, storyIds: [world.pricingId] });

        yield* runBrief({ harness });

        const outsiderRequests = Array.filter(
          harness.requests,
          (request) => !mentions(request, LAUNCH_TITLE),
        );
        const [bruno] = yield* briefsOf(BRUNO_MEMBER_ID);
        const [fabia] = yield* briefsOf(FABIA_MEMBER_ID);
        const austin = yield* briefsOf(AUSTIN_MEMBER_ID);
        const [copies, leads] = Array.partition(
          [bruno, fabia],
          (row) => row?.copiedFromBriefId === null,
        );
        const members = yield* db.member.count({
          where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
        });
        const rows = yield* db.memberStoryBrief.findMany({
          where: { organizationId: REINTERSECT_ORG_ID, windowEndedAt: new Date(NOW_MS) },
          select: { signatureKey: true },
        });

        expect(harness.requests).toHaveLength(2);
        expect(outsiderRequests).toHaveLength(1);
        expect(JSON.stringify(outsiderRequests)).not.toContain("slipped");
        expect(Array.every(yield* harness.rows, ({ input }) => Option.isSome(input))).toBe(true);
        expect(rows).toHaveLength(members);
        expect(Array.dedupe(Array.map(rows, ({ signatureKey }) => signatureKey))).toHaveLength(2);
        expect(bruno?.sentences).toStrictEqual([
          {
            section: "direction",
            text: "The launch slipped a week.",
            storyIds: [world.launchId],
            sources: [
              { kind: "story", id: world.launchId },
              { kind: "conversation", id: world.privatePostId },
            ],
            gates: [PRIVATE],
            accessGates: [PRIVATE],
          },
          {
            section: "direction",
            text: "Pricing settled on annual plans.",
            storyIds: [world.pricingId],
            sources: [
              { kind: "story", id: world.pricingId },
              { kind: "conversation", id: world.publicPostId },
            ],
            gates: [],
            accessGates: [],
          },
        ]);
        expect(fabia?.sentences).toStrictEqual(bruno?.sentences);
        expect(fabia?.signatureKey).toBe(bruno?.signatureKey);
        expect(leads).toHaveLength(1);
        expect(leads[0]?.costUsd).toBe(0.02);
        expect(copies[0]?.copiedFromBriefId).toBe(leads[0]?.id);
        expect(copies[0]?.costUsd).toBeNull();
        expect(austin).toHaveLength(1);
        expect(austin[0]?.sentences).toStrictEqual([
          {
            section: "direction",
            text: "Pricing settled on annual plans.",
            storyIds: [world.pricingId],
            sources: [
              { kind: "story", id: world.pricingId },
              { kind: "conversation", id: world.publicPostId },
            ],
            gates: [],
            accessGates: [],
          },
        ]);
        expect(JSON.stringify(austin)).not.toContain(world.launchId);
        expect(JSON.stringify(austin)).not.toContain(world.privatePostId);
        expect(yield* harness.events).toStrictEqual([
          {
            event: "story_brief_written",
            properties: {
              trigger: "nightly",
              members,
              distinct_keys: 2,
              sentences: INSIDER_COUNT * 2 + (members - INSIDER_COUNT),
              cost_usd: expect.closeTo(0.03),
              $insert_id: `story_brief_written:${REINTERSECT_ORG_ID}:${NOW_MS}`,
            },
          },
        ]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "writes every brief privately when a story draws on Discord content",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const harness = yield* makeHarness(() =>
          answer([{ text: "Pricing settled.", stories: ["s1"], evidence: [] }], 0.01),
        );

        yield* markDiscordOrigin({
          key: "brief-discord",
          teamId: PUBLIC_CIRCLE_ID,
          postId: world.publicPostId,
        });
        yield* runBrief({ harness });

        const rows = yield* harness.rows;

        expect(harness.requests).toHaveLength(2);
        expect(rows).toHaveLength(2);
        expect(Array.map(rows, ({ input, output }) => ({ input, output }))).toStrictEqual([
          { input: Option.none(), output: Option.none() },
          { input: Option.none(), output: Option.none() },
        ]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives a private Now sentence only to the readers who pass its gate",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedAccessWorld;

        const storyId = yield* seedStory({ title: "Budget", hoursAgo: 1, docGates: [PRIVATE] });
        const harness = yield* makeHarness(() =>
          answer(
            [{ text: "The budget moved to annual plans.", stories: ["s1"], evidence: [] }],
            0.01,
          ),
        );

        yield* harness.collab.seed({
          storyId,
          doc: storyDocJson(
            "Budget",
            ...nowRegion(
              text("The budget moved to annual plans. "),
              gated(`The private budget is ${CANARY}.`, PRIVATE),
            ),
          ),
        });

        yield* runBrief({ harness });

        const [insiders, outsiders] = Array.partition(
          harness.requests,
          (request) => !mentions(request, CANARY),
        );
        const [austin] = yield* briefsOf(AUSTIN_MEMBER_ID);
        const [bruno] = yield* briefsOf(BRUNO_MEMBER_ID);

        expect(insiders).toHaveLength(1);
        expect(outsiders).toHaveLength(1);
        expect(JSON.stringify(outsiders)).toContain("The budget moved to annual plans.");
        expect(austin?.signatureKey).not.toBe(bruno?.signatureKey);
        expect(bruno?.sentences).toMatchObject([
          { storyIds: [storyId], gates: [], accessGates: [PRIVATE] },
        ]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "copies a fresh brief for the same readers and drops every sentence a reader can't open",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const outsiderKey = storyBriefKey({
          secret: Option.some(Redacted.make(SECRET)),
          organizationId: REINTERSECT_ORG_ID,
          storyIds: [world.pricingId],
          gates: [],
        });
        const fresh = yield* db.memberStoryBrief.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_RE_MEMBER_ID,
            signatureKey: outsiderKey,
            windowEndedAt: new Date(NOW_MS),
            status: "ready",
            model: "seed-model",
            sentences: [
              storedSentence("Pricing settled.", world.pricingId),
              storedSentence("The launch slipped.", world.launchId),
            ],
          },
          select: { id: true },
        });
        const harness = yield* makeHarness(() =>
          answer([{ text: "The launch slipped a week.", stories: ["s1"], evidence: [] }], 0.02),
        );

        yield* runBrief({ harness });

        const [austin] = yield* briefsOf(AUSTIN_MEMBER_ID);
        const brunoRe = yield* briefsOf(BRUNO_RE_MEMBER_ID);

        expect(harness.requests).toHaveLength(1);
        expect(Array.every(harness.requests, (request) => mentions(request, LAUNCH_TITLE))).toBe(
          true,
        );
        expect(austin?.sentences).toStrictEqual([
          storedSentence("Pricing settled.", world.pricingId),
        ]);
        expect(austin?.copiedFromBriefId).toBe(fresh.id);
        expect(austin?.costUsd).toBeNull();
        expect(austin?.model).toBe("seed-model");
        expect(Array.map(brunoRe, ({ id }) => id)).toStrictEqual([fresh.id]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a previous brief only as far as its reader can still open it",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const both = [world.pricingId, world.launchId];
        const bruno = yield* seedOlderBrief({ memberId: BRUNO_MEMBER_ID, storyIds: both });
        const austin = yield* seedOlderBrief({ memberId: AUSTIN_MEMBER_ID, storyIds: both });

        yield* seedOlderBrief({ memberId: BRUNO_RE_MEMBER_ID, storyIds: [world.launchId] });
        yield* seedOlderBrief({ memberId: FABIA_MEMBER_ID, storyIds: [world.pricingId] });
        yield* deactivateMember(FABIA_MEMBER_ID);

        const harness = yield* makeHarness(() => answer([], 0.01));

        yield* runBrief({ harness });

        expect(harness.requests).toHaveLength(2);
        expect(yield* briefsOf(BRUNO_MEMBER_ID)).toMatchObject([
          { id: bruno.id, sentences: Array.map(both, olderSentence) },
        ]);
        expect(yield* briefsOf(AUSTIN_MEMBER_ID)).toMatchObject([
          { id: austin.id, sentences: [olderSentence(world.pricingId)] },
        ]);
        expect(yield* briefsOf(BRUNO_RE_MEMBER_ID)).toStrictEqual([]);
        expect(yield* briefsOf(FABIA_MEMBER_ID)).toStrictEqual([]);
        expect(yield* harness.events).toStrictEqual([]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "deletes the brief of a reader who can no longer open any story",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;

        yield* seedOlderBrief({ memberId: AUSTIN_MEMBER_ID, storyIds: [world.pricingId] });
        yield* db.story.update({
          where: { id: world.pricingId },
          data: { dismissedAt: new Date(NOW_MS - HOUR_MS) },
        });

        const harness = yield* makeHarness(() => answer([], 0.01));

        yield* runBrief({ harness });

        expect(harness.requests).toHaveLength(1);
        expect(Array.every(harness.requests, (request) => mentions(request, LAUNCH_TITLE))).toBe(
          true,
        );
        expect(yield* briefsOf(AUSTIN_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "still groups readers with a plain hash when no server secret is configured",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const harness = yield* makeHarness(() =>
          answer([{ text: "Pricing settled.", stories: ["s1"], evidence: [] }], 0.01),
        );

        yield* runBrief({ harness, keyed: false });

        const [austin] = yield* briefsOf(AUSTIN_MEMBER_ID);

        expect(harness.requests).toHaveLength(2);
        expect(austin?.signatureKey).toBe(
          storyBriefKey({
            secret: Option.none(),
            organizationId: REINTERSECT_ORG_ID,
            storyIds: [world.pricingId],
            gates: [],
          }),
        );
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "does nothing while the stories kill switch is off",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const older = yield* seedOlderBrief({
          memberId: AUSTIN_MEMBER_ID,
          storyIds: [world.launchId],
        });
        const harness = yield* makeHarness(() =>
          answer([{ text: "Pricing settled.", stories: ["s1"], evidence: [] }], 0.01),
        );

        yield* runBrief({ harness, config: [["STORIES_JOBS", "false"]] });

        expect(harness.requests).toStrictEqual([]);
        expect(yield* briefsOf(BRUNO_MEMBER_ID)).toStrictEqual([]);
        expect(Array.map(yield* briefsOf(AUSTIN_MEMBER_ID), ({ id }) => id)).toStrictEqual([
          older.id,
        ]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});

const PRICING_ANSWER = [
  { text: "Pricing settled on annual plans.", stories: ["s1"], evidence: [] },
];

describe("write-story-brief for readers without a brief", () => {
  it.effect(
    "writes one brief for a reader who opens Stories without one and shares it only with their key",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const harness = yield* makeHarness(() => answer(PRICING_ANSWER, 0.01));

        yield* runBrief({ harness, payload: { trigger: "viewer", memberId: AUSTIN_MEMBER_ID } });

        const [austin] = yield* briefsOf(AUSTIN_MEMBER_ID);
        const [brunoRe] = yield* briefsOf(BRUNO_RE_MEMBER_ID);

        expect(harness.requests).toHaveLength(1);
        expect(JSON.stringify(harness.requests)).not.toContain(LAUNCH_TITLE);
        expect(austin?.sentences).toStrictEqual([
          {
            section: "direction",
            text: "Pricing settled on annual plans.",
            storyIds: [world.pricingId],
            sources: [{ kind: "story", id: world.pricingId }],
            gates: [],
            accessGates: [],
          },
        ]);
        expect(brunoRe?.signatureKey).toBe(austin?.signatureKey);
        expect(yield* briefsOf(BRUNO_MEMBER_ID)).toStrictEqual([]);
        expect(yield* briefsOf(FABIA_MEMBER_ID)).toStrictEqual([]);
        expect(yield* harness.events).toMatchObject([
          {
            event: "story_brief_written",
            properties: {
              trigger: "viewer",
              distinct_keys: 1,
              $insert_id: `story_brief_written:${REINTERSECT_ORG_ID}:viewer:${AUSTIN_MEMBER_ID}:${NOW_MS}`,
            },
          },
        ]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a reader's own brief alone and fills only the readers on their key who have none",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const older = yield* seedOlderBrief({
          memberId: BRUNO_MEMBER_ID,
          storyIds: [world.pricingId],
        });
        const harness = yield* makeHarness(() => answer(PRICING_ANSWER, 0.02));

        yield* runBrief({ harness, payload: { trigger: "viewer", memberId: BRUNO_MEMBER_ID } });

        const [fabia] = yield* briefsOf(FABIA_MEMBER_ID);

        expect(harness.requests).toHaveLength(1);
        expect(Array.every(harness.requests, (request) => mentions(request, LAUNCH_TITLE))).toBe(
          true,
        );
        expect(Array.map(yield* briefsOf(BRUNO_MEMBER_ID), ({ id }) => id)).toStrictEqual([
          older.id,
        ]);
        expect(fabia?.sentences).toMatchObject([{ storyIds: [world.launchId], gates: [PRIVATE] }]);
        expect(yield* briefsOf(AUSTIN_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "copies a brief written for the same readers in the last day instead of calling the model",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const fresh = yield* db.memberStoryBrief.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_RE_MEMBER_ID,
            signatureKey: storyBriefKey({
              secret: Option.some(Redacted.make(SECRET)),
              organizationId: REINTERSECT_ORG_ID,
              storyIds: [world.pricingId],
              gates: [],
            }),
            windowEndedAt: new Date(NOW_MS - HOUR_MS),
            generatedAt: new Date(NOW_MS - HOUR_MS),
            status: "ready",
            model: "seed-model",
            sentences: [storedSentence("Pricing settled.", world.pricingId)],
          },
          select: { id: true },
        });
        const harness = yield* makeHarness(() => answer(PRICING_ANSWER, 0.01));

        yield* runBrief({ harness, payload: { trigger: "viewer", memberId: AUSTIN_MEMBER_ID } });

        const [austin] = yield* briefsOf(AUSTIN_MEMBER_ID);

        expect(harness.requests).toStrictEqual([]);
        expect(austin?.sentences).toStrictEqual([
          storedSentence("Pricing settled.", world.pricingId),
        ]);
        expect(austin?.copiedFromBriefId).toBe(fresh.id);
        expect(austin?.model).toBe("seed-model");
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "marks a reader whose brief had nothing to say so they aren't asked again",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedWorld;

        const harness = yield* makeHarness(() => answer([], 0.01));

        yield* runBrief({ harness, payload: { trigger: "viewer", memberId: AUSTIN_MEMBER_ID } });
        yield* runBrief({ harness, payload: { trigger: "viewer", memberId: AUSTIN_MEMBER_ID } });

        expect(harness.requests).toHaveLength(1);
        expect(
          Array.map(yield* briefsOf(AUSTIN_MEMBER_ID), ({ sentences }) => sentences),
        ).toStrictEqual([[]]);
        expect(yield* harness.events).toStrictEqual([]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "fills every reader without a brief once detection creates stories and keeps everyone else's",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        const world = yield* seedWorld;
        const older = yield* seedOlderBrief({
          memberId: AUSTIN_MEMBER_ID,
          storyIds: [world.pricingId],
        });
        const harness = yield* makeHarness(() => answer(PRICING_ANSWER, 0.01));

        yield* runBrief({ harness, payload: { trigger: "created" } });

        expect(harness.requests).toHaveLength(2);
        expect(Array.map(yield* briefsOf(AUSTIN_MEMBER_ID), ({ id }) => id)).toStrictEqual([
          older.id,
        ]);
        expect(yield* briefsOf(BRUNO_MEMBER_ID)).toHaveLength(1);
        expect(yield* briefsOf(BRUNO_RE_MEMBER_ID)).toHaveLength(1);
        expect(yield* harness.events).toMatchObject([
          { event: "story_brief_written", properties: { trigger: "created", distinct_keys: 2 } },
        ]);
      }).pipe(Effect.provide(BriefTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
