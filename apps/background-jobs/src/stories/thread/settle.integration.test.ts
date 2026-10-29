import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer, seedStorySource } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { tryRedis } from "#lib/notifications/redis";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { storyCollabViewsPresenceKey } from "./presence.ts";
import { failWritingStory, settleWrittenStory } from "./settle.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const LIVE_FOR_MS = 30_000;

interface CapturedEvent {
  readonly event: string;
  readonly properties: unknown;
}

const analyticsFake = Effect.map(Ref.make<ReadonlyArray<CapturedEvent>>([]), (captured) => ({
  captured: Ref.get(captured),
  layer: Layer.succeed(AnalyticsService, {
    forSubject: () => ({
      capture: (event: string, properties: unknown) =>
        Ref.update(captured, Array.append({ event, properties })),
    }),
  } as never),
}));

const SettleTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  NotificationsTestLayer,
  RedisTestLayer,
);

const seedWritingStory = (composeState: "finding" | "writing" = "writing") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const story = yield* db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        createdByKind: "person",
        createdByMemberId: BRUNO_MEMBER_ID,
        title: "Pricing",
        composeState,
        composePrompt: "Everything about pricing",
        composeRequestedByMemberId: BRUNO_MEMBER_ID,
      },
      select: { id: true },
    });

    yield* seedStorySource({ storyId: story.id });

    return story.id;
  });

const composeOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.findUniqueOrThrow({
      where: { id: storyId },
      select: {
        composeState: true,
        composePrompt: true,
        composeFailure: true,
        composeRequestedByMemberId: true,
      },
    }),
  );

const notices = Effect.flatMap(NotificationsTest, ({ getScheduledNotifications }) =>
  Effect.map(getScheduledNotifications, (scheduled) =>
    Array.map(scheduled, ({ id, payload }) => ({ id, payload })),
  ),
);

const CLEARED = {
  composeState: null,
  composePrompt: null,
  composeFailure: null,
  composeRequestedByMemberId: null,
};

describe("settling a found story", () => {
  it.effect(
    "clears the compose fields, records the thread and tells a requester who isn't looking",
    () =>
      Effect.gen(function* () {
        const analytics = yield* analyticsFake;

        const storyId = yield* seedWritingStory();

        yield* settleWrittenStory({ storyId, written: true }).pipe(Effect.provide(analytics.layer));

        expect(yield* composeOf(storyId)).toStrictEqual(CLEARED);
        expect(yield* analytics.captured).toStrictEqual([
          { event: "story_thread_created", properties: { story_id: storyId, source_count: 1 } },
        ]);
        expect(yield* notices).toStrictEqual([
          {
            id: "story-thread-ready",
            payload: { storyId, memberId: BRUNO_MEMBER_ID, notifiedAt: expect.any(Number) },
          },
        ]);
      }).pipe(Effect.provide(SettleTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "skips the notification while the requester has the story open",
    () =>
      Effect.gen(function* () {
        const analytics = yield* analyticsFake;

        const storyId = yield* seedWritingStory();

        yield* tryRedis((redis) =>
          redis.zadd(storyCollabViewsPresenceKey(storyId), LIVE_FOR_MS, "room|replica"),
        );
        yield* settleWrittenStory({ storyId, written: true }).pipe(Effect.provide(analytics.layer));

        expect(yield* composeOf(storyId)).toStrictEqual(CLEARED);
        expect(yield* analytics.captured).toHaveLength(1);
        expect(yield* notices).toStrictEqual([]);
      }).pipe(Effect.provide(SettleTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a write that needs a retry, and a story that's still finding, as they are",
    () =>
      Effect.gen(function* () {
        const analytics = yield* analyticsFake;

        const writing = yield* seedWritingStory();
        const finding = yield* seedWritingStory("finding");

        yield* settleWrittenStory({ storyId: writing, written: false }).pipe(
          Effect.provide(analytics.layer),
        );
        yield* settleWrittenStory({ storyId: finding, written: true }).pipe(
          Effect.provide(analytics.layer),
        );

        expect(yield* composeOf(writing)).toMatchObject({ composeState: "writing" });
        expect(yield* composeOf(finding)).toMatchObject({ composeState: "finding" });
        expect(yield* analytics.captured).toStrictEqual([]);
        expect(yield* notices).toStrictEqual([]);
      }).pipe(Effect.provide(SettleTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails a story whose write failed for good and tells its requester",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedWritingStory();

        yield* failWritingStory(storyId);

        expect(yield* composeOf(storyId)).toMatchObject({
          composeState: "failed",
          composeFailure: "model_failed",
        });
        expect(yield* notices).toStrictEqual([
          {
            id: "story-thread-failed",
            payload: { storyId, memberId: BRUNO_MEMBER_ID, notifiedAt: expect.any(Number) },
          },
        ]);
      }).pipe(Effect.provide(SettleTestLayer)),
    TEST_TIMEOUT,
  );
});
