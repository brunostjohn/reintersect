import { Duration, Effect, Option, Stream } from "effect";
import { RedisClientService } from "#services/redis";

export const CONNECT_WAKE_CHANNEL = "reintersect::connect::wake";

export const CONNECT_WAKE_TIMEOUT = Duration.seconds(1);

const WAKE_MESSAGE = "wake";

export const wakeConnectDrain = Effect.serviceOption(RedisClientService).pipe(
  Effect.flatMap(
    Option.match({
      onNone: () => Effect.logDebug("Connect wake skipped: no Redis in this context"),
      onSome: (client) =>
        Effect.tryPromise(() =>
          client.getConnection.publish(CONNECT_WAKE_CHANNEL, WAKE_MESSAGE),
        ).pipe(Effect.timeout(CONNECT_WAKE_TIMEOUT), Effect.asVoid),
    }),
  ),
  Effect.withSpan("connect.wake.publish"),
  Effect.catchAllCause((cause) => Effect.logWarning("Connect wake failed", cause)),
);

export const connectWakeSignals = Stream.unwrapScoped(
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    const channel = yield* redis.subscribe(CONNECT_WAKE_CHANNEL);
    const wakes = yield* channel.subscribe;

    return Stream.concat(Stream.void, Stream.as(wakes, undefined));
  }),
);
