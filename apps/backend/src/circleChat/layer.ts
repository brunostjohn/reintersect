import {
  BackgroundJobs,
  DmExtrasSchedulingLive,
  StructuringSchedulingLive,
} from "@reintersect/background-jobs";
import { PosthogService, RedisClientService } from "@reintersect/effect/services";
import { Layer } from "effect";
import { CircleChatFlagCache } from "#circleChat/flag";
import { CircleChatStructuringSchedulerLive } from "#circleChat/scheduling";

export const CircleChatServicesLive = Layer.mergeAll(
  CircleChatStructuringSchedulerLive.pipe(Layer.provide(StructuringSchedulingLive)),
  DmExtrasSchedulingLive,
  CircleChatFlagCache.Default,
);

export const CircleChatLayer = CircleChatServicesLive.pipe(
  Layer.provide(
    Layer.mergeAll(BackgroundJobs.Default, RedisClientService.Default, PosthogService.Default),
  ),
);
