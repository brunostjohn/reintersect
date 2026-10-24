import { CallSchedulerLive } from "@reintersect/background-jobs/services/callScheduler";
import { DmExtrasSchedulingLive } from "@reintersect/background-jobs/services/dmExtrasScheduling";
import { IntegrationBlockUiLive } from "@reintersect/background-jobs/services/integrationBlockUi";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { AppInteractiveDeliveries, IntegrationBlockAssetStore } from "@reintersect/effect/services";
import { TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { CircleChatFlagCache } from "#circleChat/flag";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";

const unreachableAppCall = () =>
  Effect.die(new Error("Server mutator tests never reach an installed app"));

const IntegrationBlockHostTestLayer = Layer.mergeAll(
  IntegrationBlockUiLive,
  Layer.succeed(IntegrationBlockAssetStore, { store: unreachableAppCall }),
  Layer.succeed(
    AppInteractiveDeliveries,
    AppInteractiveDeliveries.make({
      blockRender: unreachableAppCall,
      blockAction: unreachableAppCall,
      blockInsert: unreachableAppCall,
      selectSearch: unreachableAppCall,
      referenceResolve: unreachableAppCall,
      referenceSearch: unreachableAppCall,
      messageActionRun: unreachableAppCall,
      commandRun: unreachableAppCall,
    }),
  ),
);

export const createServerTestLayer = ({ seed }: { seed: boolean }) => {
  const dbLayer = createAllDbsLayer({ seed });

  return Layer.mergeAll(
    dbLayer,
    TestLayer,
    BackgroundJobsTestLayer,
    CallSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    DmExtrasSchedulingLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
    CircleChatFlagCache.Default.pipe(Layer.provide(TestLayer)),
    Layer.succeed(CircleChatStructuringScheduler, {
      schedule: () => Effect.void,
      steerRun: () => Effect.void,
    }),
    IntegrationBlockHostTestLayer,
  );
};
