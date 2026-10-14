import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { Array, Context, Effect, Layer, Option } from "effect";
import { CircleChatFlagCache, circleChatEnabled } from "#circleChat/flag";
import { CircleChatServicesLive } from "#circleChat/layer";
import {
  CircleChatStructuringScheduler,
  scheduleCircleChatStructuring,
} from "#circleChat/scheduling";

const TestInfrastructure = Layer.mergeAll(
  BackgroundJobsTestLayer,
  RedisTestLayer,
  PosthogTestLayer,
);

describe("CircleChatServicesLive", () => {
  it.scoped("builds the scheduler and the flag cache that deferred push effects need", () =>
    Effect.gen(function* () {
      const context = yield* Layer.build(
        CircleChatServicesLive.pipe(Layer.provide(TestInfrastructure)),
      );

      expect(Option.isSome(Context.getOption(context, CircleChatStructuringScheduler))).toBe(true);
      expect(Option.isSome(Context.getOption(context, CircleChatFlagCache))).toBe(true);
    }),
  );

  it.effect("schedules a card refresh and answers the flag through the shared layer", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      yield* scheduleCircleChatStructuring({
        teamId: "team-1",
        unfiledMessageIds: [],
        conversationIds: ["post-1"],
        activity: { id: createUlid(1000), occurredAt: 1000 },
      });

      expect(Array.map(yield* jobs.getScheduledJobs, ({ jobId }) => jobId)).toEqual([
        "refresh-conversation-card",
        "refresh-conversation-card",
      ]);
      expect(yield* circleChatEnabled({ orgId: "org-1", userId: "user-1" })).toBe(true);
    }).pipe(Effect.provide(CircleChatServicesLive.pipe(Layer.provideMerge(TestInfrastructure)))),
  );
});
