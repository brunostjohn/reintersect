import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { ScoreNotificationRelevance } from "#jobs/scoreNotificationRelevance";

const relevance = vi.hoisted(() => ({
  enabled: true,
  scoredReplyIds: [] as ReadonlyArray<string>,
  scores: [] as ReadonlyArray<{ readonly memberId: string; readonly relevance: number }>,
}));

vi.mock("#notifications/relevance", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    notificationRelevanceKey: ({
      notificationIds,
      postId,
      replyIds,
    }: {
      readonly notificationIds: ReadonlyArray<string>;
      readonly postId: string;
      readonly replyIds: ReadonlyArray<string>;
    }) => `relevance-${postId}-${replyIds.at(-1) ?? "post"}-${notificationIds.at(0) ?? "none"}`,
    relevanceScoringEnabled: () => EffectModule.succeed(relevance.enabled),
    scoreRecipients: ({ replyIds }: { readonly replyIds: ReadonlyArray<string> }) => {
      relevance.scoredReplyIds = replyIds;

      return EffectModule.succeed(relevance.scores);
    },
  };
});

const POST_ID = "post-scored";

const NOTIFICATIONS = [
  { id: "notification-bruno", memberId: "bruno", notificationType: "new-circle-post" },
  { id: "notification-bruno-2", memberId: "bruno", notificationType: "new-circle-post" },
  { id: "notification-fabia", memberId: "fabia", notificationType: "new-circle-post" },
];

const makeLayer = (
  post: unknown = { authorId: "author", author: { member: { userId: "author-user" } } },
) => {
  const updateMany = vi.fn(() => Effect.succeed({ count: 1 }));

  return {
    updateMany,
    layer: Layer.mergeAll(
      AnalyticsTestLayer,
      Layer.succeed(MeilisearchService, {} as never),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findUnique: () =>
            Effect.succeed(post === null ? null : { ...(post as object), team: { orgId: "org" } }),
        },
        notification: { findMany: () => Effect.succeed(NOTIFICATIONS), updateMany },
      } as never),
    ),
  };
};

const run = (replyIds: ReadonlyArray<string> = []) =>
  ScoreNotificationRelevance.run(
    { notificationIds: NOTIFICATIONS.map(({ id }) => id), postId: POST_ID, replyIds },
    Option.none(),
  );

describe("ScoreNotificationRelevance", () => {
  it("is registered under a stable id", () => {
    expect(ScoreNotificationRelevance.id).toBe("score-notification-relevance");
  });

  it.effect("writes each recipient's score and reports the batch once", () => {
    relevance.enabled = true;
    relevance.scores = [
      { memberId: "bruno", relevance: 0.75 },
      { memberId: "fabia", relevance: 0.2 },
    ];
    const { layer, updateMany } = makeLayer();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* run();

      expect(updateMany).toHaveBeenCalledTimes(2);
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: { in: ["notification-bruno", "notification-bruno-2"] } },
        data: { relevance: 0.75 },
      });
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: { in: ["notification-fabia"] } },
        data: { relevance: 0.2 },
      });

      const events = yield* posthog.getCapturedEvents;

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "notification_relevance_scored",
        distinctId: "author-user",
        properties: {
          notification_type: "new-circle-post",
          post_id: POST_ID,
          reply_count: 0,
          recipient_count: 2,
          scored_count: 2,
          relevant_count: 1,
          $insert_id: `notification_relevance_scored:relevance-${POST_ID}-post-notification-bruno`,
        },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("rescores a digest window without dropping the repeated report", () => {
    relevance.enabled = true;
    relevance.scores = [{ memberId: "bruno", relevance: 0.75 }];
    const { layer } = makeLayer();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* run(["reply-1", "reply-2"]);

      expect(relevance.scoredReplyIds).toStrictEqual(["reply-1", "reply-2"]);

      yield* run(["reply-1", "reply-2", "reply-3"]);

      const events = yield* posthog.getCapturedEvents;

      expect(events).toHaveLength(2);
      expect(events[0]).toMatchObject({
        properties: {
          reply_count: 2,
          $insert_id: `notification_relevance_scored:relevance-${POST_ID}-reply-2-notification-bruno`,
        },
      });
      expect(events[1]).toMatchObject({
        properties: {
          reply_count: 3,
          $insert_id: `notification_relevance_scored:relevance-${POST_ID}-reply-3-notification-bruno`,
        },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves every score null when the conversation has no entities", () => {
    relevance.enabled = true;
    relevance.scores = [];
    const { layer, updateMany } = makeLayer();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* run();

      expect(updateMany).not.toHaveBeenCalled();
      expect((yield* posthog.getCapturedEvents)[0]).toMatchObject({
        properties: { recipient_count: 2, scored_count: 0, relevant_count: 0 },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("scores nothing while the memory extras are turned off", () => {
    relevance.enabled = false;
    relevance.scores = [{ memberId: "bruno", relevance: 1 }];
    const { layer, updateMany } = makeLayer();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* run();

      expect(updateMany).not.toHaveBeenCalled();
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("scores nothing when the conversation is gone", () => {
    relevance.enabled = true;
    relevance.scores = [{ memberId: "bruno", relevance: 1 }];
    const { layer, updateMany } = makeLayer(null);

    return Effect.gen(function* () {
      yield* run();

      expect(updateMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
