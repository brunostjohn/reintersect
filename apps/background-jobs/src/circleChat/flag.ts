import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { Cache, Duration, Effect, Layer } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";

const CIRCLE_CHAT_FLAG_CACHE_CAPACITY = 1000;
const CIRCLE_CHAT_FLAG_CACHE_TTL = Duration.seconds(60);

export class CircleChatFlagCache extends Effect.Service<CircleChatFlagCache>()(
  "@reintersect/background-jobs/CircleChatFlagCache",
  {
    effect: Effect.gen(function* () {
      const flags = yield* Cache.make({
        capacity: CIRCLE_CHAT_FLAG_CACHE_CAPACITY,
        timeToLive: CIRCLE_CHAT_FLAG_CACHE_TTL,
        lookup: (organizationId: string) =>
          evaluateOrganizationFlag({ flag: CIRCLE_CHAT_FLAG, organizationId }),
      });

      return { isEnabled: (organizationId: string) => flags.get(organizationId) };
    }),
  },
) {}

export const CircleChatFlagLive = Layer.effect(
  CircleChatFlag,
  Effect.map(CircleChatFlagCache, (cache) => CircleChatFlag.of({ isEnabled: cache.isEnabled })),
).pipe(Layer.provide(CircleChatFlagCache.Default));
