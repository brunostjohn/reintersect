import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { loadStoryPassFacts } from "#stories/write/passes";
import { lockedQuietActivity } from "./activity.ts";
import { quietDaysAgo, seedQuietSource, seedQuietStory } from "./testFixtures.ts";

describe("lockedQuietActivity", () => {
  it.effect(
    "rereads activity that landed after the pass facts and counts an unseen gate as recent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const story = yield* seedQuietStory({
          title: "Late activity",
          phase: "discussing",
          phaseChangedAt: quietDaysAgo(30),
          lastActivityAt: quietDaysAgo(20),
        });

        yield* seedQuietSource({
          storyId: story.id,
          key: "late-shared",
          lastActivityAt: quietDaysAgo(20),
          gate: null,
        });

        const facts = yield* loadStoryPassFacts({
          organizationId: REINTERSECT_ORG_ID,
          storyId: story.id,
        });

        yield* db.storySource.updateMany({
          where: { storyId: story.id, sourceKey: "conv:quiet-late-shared" },
          data: { lastActivityAt: quietDaysAgo(3) },
        });
        yield* seedQuietSource({
          storyId: story.id,
          key: "late-private",
          lastActivityAt: quietDaysAgo(1),
          gate: circleStoryGate(PRIVATE_CIRCLE_ID),
        });

        const activity = yield* lockedQuietActivity({ storyId: story.id, facts });

        expect(activity).toStrictEqual({
          coveredAt: quietDaysAgo(3),
          decidingAt: quietDaysAgo(1),
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
