import { connectWakeSignals } from "@reintersect/effect/services/connect";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Layer, Schedule, Stream } from "effect";
import { ConnectWake } from "#connect/types";

export const CONNECT_WAKE_RESUBSCRIBE_CAP = Duration.seconds(30);

const RESUBSCRIBE = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.union(Schedule.spaced(CONNECT_WAKE_RESUBSCRIBE_CAP)),
  Schedule.jittered,
);

export const ConnectWakeLive = Layer.effect(
  ConnectWake,
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    return {
      signals: connectWakeSignals.pipe(
        Stream.tapError((cause) =>
          Effect.logWarning("Connect wake subscription failed, subscribing again", { cause }),
        ),
        Stream.retry(RESUBSCRIBE),
        Stream.catchAll(() => Stream.never),
        Stream.provideService(RedisClientService, redis),
      ),
    };
  }),
);
