import type { CascadeUnit } from "#stories/assign/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  decisionSourceKey,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Order, Ref, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { decisionRow, publishDecision, seedStory, sourceRow } from "#stories/assign/testFixtures";
import { scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { linkToImport } from "#stories/provenanceTestFixtures";
import { goesQuiet } from "#stories/quiet/decide";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "#stories/regate/contract";
import { conversationUnitKey, dmWindowUnitKey } from "#stories/units/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { createDetectedStory } from "./create.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const NOW = new Date("2026-10-24T03:00:00.000Z");

const EARLY = new Date("2026-09-28T09:00:00.000Z");

const MIDDLE = new Date("2026-10-06T09:00:00.000Z");

const LATE = new Date("2026-10-20T09:00:00.000Z");

const CreateTestLayer = Layer.merge(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer);

const bySourceKey = Order.mapInput(
  Order.string,
  (row: { readonly sourceKey: string }) => row.sourceKey,
);

const axis = (index: number) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (position) => (position === index ? 1 : 0));

interface CapturedEvent {
  readonly subject: unknown;
  readonly event: string;
  readonly properties: unknown;
}

const analyticsFake = (fails = false) =>
  Effect.map(Ref.make<ReadonlyArray<CapturedEvent>>([]), (captured) => ({
    captured: Ref.get(captured),
    layer: Layer.succeed(AnalyticsService, {
      forAgent: (subject: unknown) => ({
        capture: (event: string, properties: unknown) =>
          fails
            ? Effect.dieMessage("PostHog is down")
            : Ref.update(captured, Array.append({ subject, event, properties })),
      }),
    } as never),
  }));

interface UnitOptions {
  readonly postId: string;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly gate?: StoryGate;
  readonly embedding?: ReadonlyArray<number>;
}

const conversationUnit = ({
  postId,
  startedAt,
  lastActivityAt,
  gate,
  embedding,
}: UnitOptions): CascadeUnit => ({
  unitKey: conversationUnitKey(postId),
  kind: "conversation",
  sourceId: postId,
  gate: Option.fromNullable(gate),
  eligible: true,
  embedding: Option.fromNullable(embedding),
  startedAt,
  lastActivityAt,
  memberships: [],
  triggers: [],
});

describe("createDetectedStory", () => {
  it.effect(
    "creates a workspace story with machine sources, a profile and a story_created event",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake();
        const [p1, p2, p3] = yield* Effect.all(
          Array.makeBy(3, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const units = [
          conversationUnit({
            postId: p1,
            startedAt: MIDDLE,
            lastActivityAt: MIDDLE,
            embedding: axis(0),
          }),
          conversationUnit({
            postId: p2,
            startedAt: EARLY,
            lastActivityAt: LATE,
            embedding: axis(1),
          }),
          conversationUnit({ postId: p3, startedAt: MIDDLE, lastActivityAt: MIDDLE }),
        ] as const;

        const created = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.none(),
          title: "Digest windows",
          emoji: "📬",
          units,
          confidence: 0.9,
        }).pipe(Effect.provide(analytics.layer));

        const story = yield* db.story.findUniqueOrThrow({
          where: { id: created.storyId },
          include: { state: true, sources: true, themeProfile: true },
        });
        const events = yield* analytics.captured;

        expect(created.urgency).toBe("urgent");
        expect(story).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          audienceKind: "workspace",
          audienceTeamId: null,
          title: "Digest windows",
          emoji: "📬",
          titleSource: "machine",
          phase: "discussing",
          phaseRank: 2,
          phaseSource: "machine",
          phaseChangedAt: LATE,
          createdByKind: "agent",
          createdByMemberId: null,
          startedAt: EARLY,
          lastActivityAt: LATE,
          createdAt: NOW,
          dismissedAt: null,
          mergedIntoStoryId: null,
        });
        expect(story.state).toMatchObject({ docRevision: 0 });
        expect(
          Array.sort(
            Array.map(story.sources, (source) => ({
              sourceKey: source.sourceKey,
              postId: source.postId,
              gateKind: source.gateKind,
              gateKey: source.gateKey,
              assignedBy: source.assignedBy,
              assignedRule: source.assignedRule,
              score: source.score,
              state: source.state,
            })),
            bySourceKey,
          ),
        ).toStrictEqual(
          Array.sort(
            Array.map([p1, p2, p3], (postId) => ({
              sourceKey: conversationUnitKey(postId),
              postId,
              gateKind: "story",
              gateKey: "story",
              assignedBy: "machine",
              assignedRule: "cluster",
              score: 0.9,
              state: "active",
            })),
            bySourceKey,
          ),
        );
        expect(story.themeProfile?.unitCount).toBe(2);
        expect(Array.take(story.themeProfile?.centroid ?? [], 3)).toStrictEqual([0.5, 0.5, 0]);
        expect(events).toStrictEqual([
          {
            subject: { orgId: REINTERSECT_ORG_ID, circleId: undefined },
            event: "story_created",
            properties: {
              story_id: created.storyId,
              audience_kind: "workspace",
              created_by: "machine",
              source_count: 3,
              unit_kinds: ["conversation"],
              $insert_id: `story_created:${created.storyId}`,
            },
          },
        ]);
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives a circle room's story the circle audience and gates its sources to the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedAccessWorld;

        const analytics = yield* analyticsFake();
        const gate = circleStoryGate(PRIVATE_CIRCLE_ID);
        const [p1, p2] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(PRIVATE_CIRCLE_ID)),
        );

        const created = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.some(gate),
          title: "Hiring loop",
          emoji: null,
          units: [
            conversationUnit({ postId: p1, startedAt: EARLY, lastActivityAt: MIDDLE, gate }),
            conversationUnit({ postId: p2, startedAt: MIDDLE, lastActivityAt: LATE, gate }),
          ],
          confidence: 0.75,
        }).pipe(Effect.provide(analytics.layer));

        const story = yield* db.story.findUniqueOrThrow({
          where: { id: created.storyId },
          include: { sources: true, themeProfile: true },
        });
        const events = yield* analytics.captured;

        expect(story).toMatchObject({
          audienceKind: "circle",
          audienceTeamId: PRIVATE_CIRCLE_ID,
          emoji: null,
          lastActivityAt: LATE,
        });
        expect(
          Array.map(story.sources, ({ gateKind, gateKey, gateTeamId }) => ({
            gateKind,
            gateKey,
            gateTeamId,
          })),
        ).toStrictEqual([
          { gateKind: "circle", gateKey: gate, gateTeamId: PRIVATE_CIRCLE_ID },
          { gateKind: "circle", gateKey: gate, gateTeamId: PRIVATE_CIRCLE_ID },
        ]);
        expect(story.themeProfile).toBeNull();
        expect(events).toMatchObject([
          {
            subject: { orgId: REINTERSECT_ORG_ID, circleId: PRIVATE_CIRCLE_ID },
            event: "story_created",
            properties: { audience_kind: "circle", source_count: 2 },
          },
        ]);
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives a DM room's story the pair audience and records the pair on its DM sources",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake();
        const gate = pairStoryGate(FABIA_MEMBER_ID, BRUNO_MEMBER_ID);
        const firstMessageId = createId();
        const unitKey = dmWindowUnitKey({
          memberId: BRUNO_MEMBER_ID,
          otherMemberId: FABIA_MEMBER_ID,
          firstMessageId,
        });

        const created = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.some(gate),
          title: "Offsite plans",
          emoji: "🏕️",
          units: [
            {
              ...conversationUnit({
                postId: firstMessageId,
                startedAt: EARLY,
                lastActivityAt: LATE,
                gate,
              }),
              unitKey,
              kind: "dmWindow",
            },
          ],
          confidence: 0.8,
        }).pipe(Effect.provide(analytics.layer));

        const story = yield* db.story.findUniqueOrThrow({
          where: { id: created.storyId },
          include: { sources: true },
        });
        const [lowId, highId] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

        expect(story).toMatchObject({
          audienceKind: "pair",
          audiencePairAId: lowId,
          audiencePairBId: highId,
        });
        expect(story.sources).toMatchObject([
          {
            kind: "dmWindow",
            sourceKey: unitKey,
            dmFirstMessageId: firstMessageId,
            dmMemberAId: lowId,
            dmMemberBId: highId,
            gateKind: "pair",
            gateKey: gate,
            postId: null,
          },
        ]);
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "still creates the story when analytics delivery fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake(true);
        const [p1, p2] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        const created = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.none(),
          title: "Digest windows",
          emoji: "📬",
          units: [
            conversationUnit({ postId: p1, startedAt: EARLY, lastActivityAt: MIDDLE }),
            conversationUnit({ postId: p2, startedAt: MIDDLE, lastActivityAt: LATE }),
          ],
          confidence: 0.9,
        }).pipe(Effect.provide(analytics.layer));

        const sources = yield* db.storySource.count({ where: { storyId: created.storyId } });

        expect(sources).toBe(2);
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "dates the phase at the cluster's last activity, so a theme quiet for weeks can go Quiet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake();
        const [p1, p2] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        const created = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.none(),
          title: "Digest windows",
          emoji: "📬",
          units: [
            conversationUnit({ postId: p1, startedAt: EARLY, lastActivityAt: EARLY }),
            conversationUnit({ postId: p2, startedAt: EARLY, lastActivityAt: MIDDLE }),
          ],
          confidence: 0.9,
        }).pipe(Effect.provide(analytics.layer));

        const story = yield* db.story.findUniqueOrThrow({
          where: { id: created.storyId },
          select: { phase: true, phaseChangedAt: true, lastActivityAt: true, createdAt: true },
        });

        expect(story).toStrictEqual({
          phase: "discussing",
          phaseChangedAt: MIDDLE,
          lastActivityAt: MIDDLE,
          createdAt: NOW,
        });
        expect(
          goesQuiet({
            status: story,
            coveredActivityAt: story.lastActivityAt,
            nowMs: NOW.getTime(),
          }),
        ).toBe(true);
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for a regate after the story commits when another story holds a Decision too wide",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake();
        const gate = circleStoryGate(ALL_HANDS_TEAM_ID);
        const post = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const decided = yield* publishDecision({
          postId: post,
          title: "Ship the pricing page on Friday",
          createdAt: MIDDLE,
        });

        yield* seedStory("launch");
        yield* db.storySource.createMany({
          data: [
            sourceRow({
              storyId: "launch",
              sourceKey: conversationUnitKey(post),
              postId: post,
              state: "active",
            }),
            {
              ...decisionRow({ storyId: "launch", decisionId: decided, state: "active" }),
              momentKind: "decision",
              momentTitle: "Ship the pricing page on Friday",
            },
          ],
        });

        const created = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.some(gate),
          title: "Pricing page",
          emoji: null,
          units: [conversationUnit({ postId: post, startedAt: EARLY, lastActivityAt: LATE, gate })],
          confidence: 0.8,
        }).pipe(Effect.provide(analytics.layer));

        const held = yield* db.storySource.findFirstOrThrow({
          where: { storyId: "launch", sourceKey: decisionSourceKey(decided) },
          select: { gateKey: true, state: true },
        });
        const derived = yield* db.storySource.findFirstOrThrow({
          where: { storyId: created.storyId, sourceKey: decisionSourceKey(decided) },
          select: { gateKey: true, state: true },
        });
        const regates = yield* scheduledStoryJobs(
          REGATE_STORY_SOURCES_JOB,
          RegateStorySourcesPayload,
        );

        expect(held).toStrictEqual({ gateKey: "story", state: "active" });
        expect(derived).toStrictEqual({ gateKey: gate, state: "active" });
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
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "removes the story again when its sources can't be placed, so a retried detection starts clean",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake();
        const missingPost = createId();

        const exit = yield* createDetectedStory({
          organizationId: REINTERSECT_ORG_ID,
          room: Option.none(),
          title: "Sources that never landed",
          emoji: null,
          units: [
            conversationUnit({ postId: missingPost, startedAt: EARLY, lastActivityAt: LATE }),
          ],
          confidence: 0.8,
        }).pipe(Effect.provide(analytics.layer), Effect.exit);

        const left = yield* db.story.count({ where: { title: "Sources that never landed" } });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(left).toBe(0);
        expect(yield* analytics.captured).toStrictEqual([]);
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "opens a normal first write for a story made only of imported history and an urgent one otherwise",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());

        const analytics = yield* analyticsFake();
        const [imported, live] = yield* Effect.all(
          Array.makeBy(2, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );

        yield* linkToImport({ teamId: ALL_HANDS_TEAM_ID, postIds: [imported] });

        const unitOf = (postId: string) =>
          conversationUnit({ postId, startedAt: EARLY, lastActivityAt: EARLY });
        const create = (first: string, ...rest: ReadonlyArray<string>) =>
          createDetectedStory({
            organizationId: REINTERSECT_ORG_ID,
            room: Option.none(),
            title: "Digest windows",
            emoji: "📬",
            units: [unitOf(first), ...Array.map(rest, unitOf)],
            confidence: 0.9,
          }).pipe(Effect.provide(analytics.layer));

        const history = yield* create(imported);
        const mixed = yield* create(imported, live);

        expect(history.urgency).toBe("normal");
        expect(mixed.urgency).toBe("urgent");
      }).pipe(Effect.provide(CreateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
