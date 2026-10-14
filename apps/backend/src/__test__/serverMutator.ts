import { CallSchedulerLive, DmExtrasSchedulingLive } from "@reintersect/background-jobs";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { CircleChatFlagCache } from "#circleChat/flag";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";

export const createServerTestLayer = ({ seed }: { seed: boolean }) => {
  const dbLayer = createAllDbsLayer({ seed });

  return Layer.mergeAll(
    dbLayer,
    TestLayer,
    BackgroundJobsTestLayer,
    CallSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    DmExtrasSchedulingLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    CircleChatFlagCache.Default.pipe(Layer.provide(TestLayer)),
    Layer.succeed(CircleChatStructuringScheduler, { schedule: () => Effect.void }),
  );
};
