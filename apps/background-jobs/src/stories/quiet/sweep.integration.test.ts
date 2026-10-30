import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { circleStoryGate, STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { writeSweepPhaseMove } from "./move.ts";
import { sweepQuietStories } from "./sweep.ts";
import {
  phaseAnalyticsFake,
  QUIET_NOW,
  quietDaysAgo,
  seedImportedQuietPost,
  seedQuietSource,
  seedQuietStory,
} from "./testFixtures.ts";

const QuietSweepTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const PRIVATE_GATE = circleStoryGate(PRIVATE_CIRCLE_ID);

describe("sweepQuietStories", () => {
  it.effect(
    "quiets open stories after 14 days without covered activity and records each move once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* phaseAnalyticsFake;

        yield* seedAccessWorld;
        yield* TestClock.setTime(QUIET_NOW);

        const idle = yield* seedQuietStory({
          title: "Idle",
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(30),
          lastActivityAt: quietDaysAgo(20),
        });
        const hidden = yield* seedQuietStory({
          title: "Busy in private",
          phase: "waiting",
          phaseChangedAt: quietDaysAgo(30),
          lastActivityAt: quietDaysAgo(20),
        });
        const stale = yield* seedQuietStory({
          title: "Stale mirror",
          phase: "waiting",
          phaseChangedAt: quietDaysAgo(30),
          lastActivityAt: quietDaysAgo(20),
        });
        const done = yield* seedQuietStory({
          title: "Done",
          phase: "done",
          phaseChangedAt: quietDaysAgo(60),
          lastActivityAt: quietDaysAgo(60),
        });
        const corrected = yield* seedQuietStory({
          title: "Corrected",
          phase: "discussing",
          phaseSource: "person",
          phaseChangedAt: quietDaysAgo(3),
          lastActivityAt: quietDaysAgo(40),
        });
        const dismissed = yield* seedQuietStory({
          title: "Dismissed",
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(60),
          lastActivityAt: quietDaysAgo(60),
          dismissed: true,
        });

        yield* seedQuietSource({
          storyId: idle.id,
          key: "idle",
          lastActivityAt: quietDaysAgo(20),
          gate: null,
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
          gate: PRIVATE_GATE,
        });
        yield* seedQuietSource({
          storyId: stale.id,
          key: "stale",
          lastActivityAt: quietDaysAgo(2),
          gate: null,
        });

        yield* sweepQuietStories.pipe(Effect.provide(analytics.layer));
        yield* sweepQuietStories.pipe(Effect.provide(analytics.layer));

        const seeded = [idle.id, hidden.id, stale.id, done.id, corrected.id, dismissed.id];
        const stories = yield* db.story.findMany({
          where: { id: { in: seeded } },
          select: {
            id: true,
            phase: true,
            phaseRank: true,
            phaseSource: true,
            phaseChangedAt: true,
            waitingOnMemberIds: true,
            waitingOnPersonIds: true,
            waitingOnProbablePersonIds: true,
            lastActivityAt: true,
          },
        });
        const changes = yield* db.storyPhaseChange.findMany({ where: { storyId: { in: seeded } } });
        const storyOf = (id: string) =>
          Option.getOrUndefined(Array.findFirst(stories, (story) => story.id === id));
        const idleChange = Option.getOrUndefined(
          Array.findFirst(changes, ({ storyId }) => storyId === idle.id),
        );

        expect(storyOf(idle.id)).toMatchObject({
          phase: "quiet",
          phaseRank: STORY_PHASE_RANK.quiet,
          phaseSource: "machine",
          phaseChangedAt: new Date(QUIET_NOW),
          waitingOnMemberIds: [],
          waitingOnPersonIds: [],
          waitingOnProbablePersonIds: [],
        });
        expect(storyOf(hidden.id)).toMatchObject({
          phase: "quiet",
          waitingOnMemberIds: [],
          waitingOnPersonIds: [],
          waitingOnProbablePersonIds: [],
        });
        expect(storyOf(stale.id)).toMatchObject({
          phase: "waiting",
          lastActivityAt: quietDaysAgo(2),
        });
        expect(storyOf(done.id)).toMatchObject({ phase: "done" });
        expect(storyOf(corrected.id)).toMatchObject({
          phase: "discussing",
          phaseSource: "person",
        });
        expect(storyOf(dismissed.id)).toMatchObject({ phase: "discussing" });
        expect(changes).toHaveLength(2);
        expect(idleChange).toMatchObject({
          phase: "quiet",
          fromPhase: "discussing",
          source: "machine",
          memberId: null,
          why: null,
          evidence: null,
          at: new Date(QUIET_NOW),
        });
        expect(yield* analytics.captured).toStrictEqual(
          expect.arrayContaining([
            {
              event: "story_phase_changed",
              properties: {
                story_id: idle.id,
                from_phase: "discussing",
                to_phase: "quiet",
                cause: "sweep",
                $insert_id: `story_phase_changed:${idleChange?.id}`,
              },
            },
          ]),
        );
        expect(yield* analytics.captured).toHaveLength(2);
      }).pipe(Effect.provide(QuietSweepTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "moves a story only while its phase still matches what the sweep read",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const story = yield* seedQuietStory({
          title: "Raced",
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(30),
          lastActivityAt: quietDaysAgo(20),
        });
        const moveAs = (changeId: string) => ({
          changeId,
          from: "discussing" as const,
          to: "quiet" as const,
          at: new Date(QUIET_NOW),
        });
        const read = { phase: "discussing" as const, phaseChangedAt: quietDaysAgo(30) };

        const stale = yield* writeSweepPhaseMove({
          storyId: story.id,
          status: { ...read, phaseChangedAt: quietDaysAgo(31) },
          move: moveAs("raced-stale"),
        });
        const current = yield* writeSweepPhaseMove({
          storyId: story.id,
          status: read,
          move: moveAs("raced-current"),
        });
        const repeated = yield* writeSweepPhaseMove({
          storyId: story.id,
          status: read,
          move: moveAs("raced-repeated"),
        });
        const row = yield* db.story.findUniqueOrThrow({
          where: { id: story.id },
          select: { phase: true, phaseChangedAt: true },
        });
        const changes = yield* db.storyPhaseChange.findMany({
          where: { storyId: story.id },
          select: { id: true },
        });

        expect(Option.getOrNull(stale)).toBeNull();
        expect(Option.getOrNull(current)).toStrictEqual(moveAs("raced-current"));
        expect(Option.getOrNull(repeated)).toBeNull();
        expect(row).toStrictEqual({ phase: "quiet", phaseChangedAt: new Date(QUIET_NOW) });
        expect(changes).toStrictEqual([{ id: "raced-current" }]);
      }).pipe(Effect.provide(QuietSweepTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "quiets a story made only of imported history silently, dated when it would have gone quiet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* phaseAnalyticsFake;

        yield* seedAccessWorld;
        yield* TestClock.setTime(QUIET_NOW);

        const postId = yield* seedImportedQuietPost;
        const imported = yield* seedQuietStory({
          title: "Imported",
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(40),
          lastActivityAt: quietDaysAgo(30),
        });

        yield* seedQuietSource({
          storyId: imported.id,
          key: "imported",
          lastActivityAt: quietDaysAgo(30),
          gate: null,
          postId,
        });
        yield* sweepQuietStories.pipe(Effect.provide(analytics.layer));

        const story = yield* db.story.findUniqueOrThrow({
          where: { id: imported.id },
          select: { phase: true, phaseChangedAt: true },
        });
        const changes = yield* db.storyPhaseChange.findMany({
          where: { storyId: imported.id },
          select: { phase: true, at: true },
        });

        expect(story).toStrictEqual({ phase: "quiet", phaseChangedAt: quietDaysAgo(16) });
        expect(changes).toStrictEqual([{ phase: "quiet", at: quietDaysAgo(16) }]);
        expect(yield* analytics.captured).toStrictEqual([]);
      }).pipe(Effect.provide(QuietSweepTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
