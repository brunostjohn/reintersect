import { CallSchedulerLive } from "@reintersect/background-jobs";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Layer } from "effect";

export const createServerTestLayer = ({ seed }: { seed: boolean }) => {
  const dbLayer = createAllDbsLayer({ seed });

  return Layer.mergeAll(
    dbLayer,
    TestLayer,
    BackgroundJobsTestLayer,
    CallSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
  );
};
