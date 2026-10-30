import type { StoryUnitFeedCursor } from "#stories/units/types";
import type { StorySweepFeed } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { ASSIGN_TEST_TIMEOUT } from "#stories/assign/testFixtures";
import { SWEEP_STORY_UNITS_JOB, SweepStoryUnitsPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { dmMessage, linkDmImport } from "#stories/units/dmTestFixtures";
import { fanOutStorySweep } from "./fanOut.ts";
import { STORY_SWEEP_FEED_VERSIONS, STORY_SWEEP_FEEDS } from "./types.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const DAY = Duration.toMillis(Duration.days(1));

const FanOutTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const sweepsOfReintersect = Effect.map(
  scheduledStoryJobs(SWEEP_STORY_UNITS_JOB, SweepStoryUnitsPayload),
  (jobs) => Array.filter(jobs, ({ payload }) => payload.organizationId === REINTERSECT_ORG_ID),
);

const seedCursors = (cursorOf: (feed: StorySweepFeed) => StoryUnitFeedCursor) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyUnitCursor.createMany({
      data: Array.map(STORY_SWEEP_FEEDS, (feed) => ({
        organizationId: REINTERSECT_ORG_ID,
        feed,
        cursor: {
          at: cursorOf(feed).at,
          id: cursorOf(feed).id,
          version: STORY_SWEEP_FEED_VERSIONS[feed],
        },
      })),
    }),
  );

const setCodingCursor = (cursor: Record<string, number | string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyUnitCursor.update({
      where: {
        organizationId_feed: { organizationId: REINTERSECT_ORG_ID, feed: "codingSession" },
      },
      data: { cursor },
    }),
  );

describe("fanOutStorySweep", () => {
  it.effect(
    "sweeps a workspace that has never been swept",
    () =>
      Effect.gen(function* () {
        yield* fanOutStorySweep;

        expect(yield* sweepsOfReintersect).toHaveLength(1);
      }).pipe(Effect.provide(FanOutTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "skips a quiet workspace and sweeps it again once only a deletion lands",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const quietUntil = Date.now() + HOUR;

        yield* seedCursors(() => ({ at: quietUntil, id: "" }));
        yield* fanOutStorySweep;

        const quiet = yield* sweepsOfReintersect;

        yield* db.structuringTombstone.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "message",
            entityId: "fan-out-deleted-comment",
            deletedAt: new Date(quietUntil + MINUTE),
          },
        });
        yield* fanOutStorySweep;

        expect(quiet).toStrictEqual([]);
        expect(yield* sweepsOfReintersect).toHaveLength(1);
      }).pipe(Effect.provide(FanOutTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "treats a row at the cursor's timestamp as new only when its id sorts after the cursor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const card = yield* db.conversationCard.findUniqueOrThrow({
          where: { id: postId },
          select: { updatedAt: true },
        });
        const at = card.updatedAt.getTime();

        yield* seedCursors((feed) =>
          feed === "conversation" ? { at, id: postId } : { at: Date.now() + MINUTE, id: "" },
        );
        yield* fanOutStorySweep;

        const passed = yield* sweepsOfReintersect;

        yield* db.storyUnitCursor.update({
          where: {
            organizationId_feed: { organizationId: REINTERSECT_ORG_ID, feed: "conversation" },
          },
          data: { cursor: { at, id: "", version: STORY_SWEEP_FEED_VERSIONS.conversation } },
        });
        yield* fanOutStorySweep;

        expect(passed).toStrictEqual([]);
        expect(yield* sweepsOfReintersect).toHaveLength(1);
      }).pipe(Effect.provide(FanOutTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "sweeps a quiet workspace again once a feed's text version changes",
    () =>
      Effect.gen(function* () {
        const quietUntil = Date.now() + HOUR;

        yield* seedCursors(() => ({ at: quietUntil, id: "" }));
        yield* fanOutStorySweep;

        const quiet = yield* sweepsOfReintersect;

        yield* setCodingCursor({
          at: quietUntil,
          id: "",
          version: STORY_SWEEP_FEED_VERSIONS.codingSession - 1,
        });
        yield* fanOutStorySweep;

        expect(quiet).toStrictEqual([]);
        expect(yield* sweepsOfReintersect).toHaveLength(1);
      }).pipe(Effect.provide(FanOutTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "sweeps a feed whose cursor carries no text version",
    () =>
      Effect.gen(function* () {
        const quietUntil = Date.now() + HOUR;

        yield* seedCursors(() => ({ at: quietUntil, id: "" }));
        yield* setCodingCursor({ at: quietUntil, id: "" });
        yield* fanOutStorySweep;

        expect(yield* sweepsOfReintersect).toHaveLength(1);
      }).pipe(Effect.provide(FanOutTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "sweeps a quiet workspace once DMs sent before its cursor are imported after it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const quietUntil = Date.now() + HOUR;
        const imported = dmMessage(1, quietUntil - 30 * DAY);

        yield* seedCursors(() => ({ at: quietUntil, id: "" }));
        yield* db.memberChatMessage.create({ data: imported });
        yield* fanOutStorySweep;

        const quiet = yield* sweepsOfReintersect;

        yield* linkDmImport({ messages: [imported], materializedAt: quietUntil + MINUTE });
        yield* fanOutStorySweep;

        expect(quiet).toStrictEqual([]);
        expect(yield* sweepsOfReintersect).toHaveLength(1);
      }).pipe(Effect.provide(FanOutTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
