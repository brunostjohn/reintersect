import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import {
  phaseAnalyticsFake,
  QUIET_NOW,
  quietDaysAgo,
  seedImportedQuietPost,
  seedQuietSource,
  seedQuietStory,
} from "./testFixtures.ts";
import { wakeQuietStory } from "./wake.ts";

const WakeTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const subjectOf = (storyId: string) => ({
  organizationId: REINTERSECT_ORG_ID,
  storyId,
  circleId: Option.none<string>(),
});

describe("wakeQuietStory", () => {
  it.effect(
    "moves a quiet story back to Discussing once covered activity resumes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* phaseAnalyticsFake;

        yield* seedAccessWorld;
        yield* TestClock.setTime(QUIET_NOW);

        const story = yield* seedQuietStory({
          title: "Back again",
          phase: "quiet",
          phaseChangedAt: quietDaysAgo(5),
          lastActivityAt: quietDaysAgo(20),
        });

        yield* seedQuietSource({
          storyId: story.id,
          key: "resumed",
          lastActivityAt: quietDaysAgo(1),
          gate: null,
        });

        const move = yield* wakeQuietStory(subjectOf(story.id)).pipe(
          Effect.provide(analytics.layer),
        );
        const after = yield* db.story.findUniqueOrThrow({ where: { id: story.id } });
        const change = yield* db.storyPhaseChange.findFirstOrThrow({
          where: { storyId: story.id },
        });

        expect(Option.map(move, ({ from, to }) => ({ from, to }))).toStrictEqual(
          Option.some({ from: "quiet", to: "discussing" }),
        );
        expect(after).toMatchObject({
          phase: "discussing",
          phaseRank: STORY_PHASE_RANK.discussing,
          phaseSource: "machine",
          phaseChangedAt: new Date(QUIET_NOW),
        });
        expect(change).toMatchObject({
          phase: "discussing",
          fromPhase: "quiet",
          source: "machine",
          memberId: null,
          why: null,
        });
        expect(yield* analytics.captured).toStrictEqual([
          {
            event: "story_phase_changed",
            properties: {
              story_id: story.id,
              from_phase: "quiet",
              to_phase: "discussing",
              cause: "sweep",
              $insert_id: `story_phase_changed:${change.id}`,
            },
          },
        ]);
      }).pipe(Effect.provide(WakeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a story quiet when only material its audience can't see moved, and ignores open stories",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* phaseAnalyticsFake;

        yield* seedAccessWorld;
        yield* TestClock.setTime(QUIET_NOW);

        const hidden = yield* seedQuietStory({
          title: "Private chatter",
          phase: "quiet",
          phaseChangedAt: quietDaysAgo(5),
          lastActivityAt: quietDaysAgo(20),
        });
        const open = yield* seedQuietStory({
          title: "Open",
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(5),
          lastActivityAt: quietDaysAgo(20),
        });

        yield* seedQuietSource({
          storyId: hidden.id,
          key: "hidden-shared",
          lastActivityAt: quietDaysAgo(20),
          gate: null,
        });
        yield* seedQuietSource({
          storyId: hidden.id,
          key: "hidden-private",
          lastActivityAt: quietDaysAgo(1),
          gate: circleStoryGate(PRIVATE_CIRCLE_ID),
        });
        yield* seedQuietSource({
          storyId: open.id,
          key: "open",
          lastActivityAt: quietDaysAgo(1),
          gate: null,
        });

        const moves = yield* Effect.all([
          wakeQuietStory(subjectOf(hidden.id)),
          wakeQuietStory(subjectOf(open.id)),
        ]).pipe(Effect.provide(analytics.layer));
        const changes = yield* db.storyPhaseChange.count({
          where: { storyId: { in: [hidden.id, open.id] } },
        });
        const asleep = yield* db.story.findUniqueOrThrow({ where: { id: hidden.id } });

        expect(moves).toStrictEqual([Option.none(), Option.none()]);
        expect(asleep.phase).toBe("quiet");
        expect(changes).toBe(0);
        expect(yield* analytics.captured).toStrictEqual([]);
      }).pipe(Effect.provide(WakeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a story made only of imported history quiet on activity older than 14 days and wakes it silently on newer imported activity",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* phaseAnalyticsFake;

        yield* seedAccessWorld;
        yield* TestClock.setTime(QUIET_NOW);

        const [stalePost, recentPost] = yield* Effect.all([
          seedImportedQuietPost,
          seedImportedQuietPost,
        ]);
        const stale = yield* seedQuietStory({
          title: "Old import",
          phase: "quiet",
          phaseChangedAt: quietDaysAgo(40),
          lastActivityAt: quietDaysAgo(54),
        });
        const recent = yield* seedQuietStory({
          title: "Recent import",
          phase: "quiet",
          phaseChangedAt: quietDaysAgo(40),
          lastActivityAt: quietDaysAgo(54),
        });

        yield* seedQuietSource({
          storyId: stale.id,
          key: "stale-import",
          lastActivityAt: quietDaysAgo(20),
          gate: null,
          postId: stalePost,
        });
        yield* seedQuietSource({
          storyId: recent.id,
          key: "recent-import",
          lastActivityAt: quietDaysAgo(10),
          gate: null,
          postId: recentPost,
        });

        const moves = yield* Effect.all([
          wakeQuietStory(subjectOf(stale.id)),
          wakeQuietStory(subjectOf(recent.id)),
        ]).pipe(Effect.provide(analytics.layer));
        const stories = yield* db.story.findMany({
          where: { id: { in: [stale.id, recent.id] } },
          select: { id: true, phase: true, phaseChangedAt: true },
        });
        const phaseOf = (id: string) =>
          Option.getOrUndefined(Array.findFirst(stories, (story) => story.id === id));

        expect(Option.isNone(moves[0])).toBe(true);
        expect(Option.map(moves[1], ({ to, at }) => ({ to, at }))).toStrictEqual(
          Option.some({ to: "discussing", at: quietDaysAgo(10) }),
        );
        expect(phaseOf(stale.id)).toMatchObject({
          phase: "quiet",
          phaseChangedAt: quietDaysAgo(40),
        });
        expect(phaseOf(recent.id)).toMatchObject({
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(10),
        });
        expect(yield* analytics.captured).toStrictEqual([]);
      }).pipe(Effect.provide(WakeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
