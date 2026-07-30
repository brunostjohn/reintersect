import type { RedisError } from "#errors/index";
import type { RedisSubscriptionOptions, RedisSubscriptionReleaseOptions } from "./types";
import { Effect, Exit, Mailbox } from "effect";
import { redisSubscribeError } from "./errors";

const releaseRedisSubscription = Effect.fn("redis.subscribe.release")(function* ({
  channel,
  subscription,
}: RedisSubscriptionReleaseOptions) {
  yield* Effect.logDebug("Closing Redis subscription", {
    channel,
    operation: "redis-subscription-release",
    status: "started",
  });

  yield* Effect.all(
    [
      Effect.tryPromise({
        try: () => subscription.unsubscribe(channel),
        catch: (error) => redisSubscribeError("Failed to unsubscribe from the channel.", error),
      }).pipe(
        Effect.catchTag("RedisError", () =>
          Effect.logError("Failed to unsubscribe from Redis channel", {
            channel,
            operation: "redis-subscription-unsubscribe",
            status: "failed",
          }),
        ),
      ),
      Effect.tryPromise({
        try: () => subscription.quit(),
        catch: (error) =>
          redisSubscribeError("Failed to close the subscription connection.", error),
      }).pipe(
        Effect.catchTag("RedisError", () =>
          Effect.logError("Failed to close Redis subscription connection", {
            channel,
            operation: "redis-subscription-close",
            status: "failed",
          }),
        ),
      ),
    ],
    { concurrency: 1, discard: true },
  );
});

const acquireRedisSubscription = Effect.fn("redis.subscribe.acquire")(function* ({
  channel,
  redis,
}: RedisSubscriptionOptions) {
  const subscription = yield* Effect.try({
    try: () => redis.duplicate(),
    catch: (error) => redisSubscribeError("Failed to create the subscription connection.", error),
  });

  yield* Effect.tryPromise({
    try: () => subscription.subscribe(channel),
    catch: (error) => redisSubscribeError("Failed to subscribe to the channel.", error),
  }).pipe(Effect.tapError(() => releaseRedisSubscription({ channel, subscription })));

  return subscription;
});

const acquireScopedRedisSubscription = Effect.fn("redis.subscribe.acquireScoped")(
  (options: RedisSubscriptionOptions) =>
    Effect.acquireRelease(acquireRedisSubscription(options), (subscription) =>
      releaseRedisSubscription({ channel: options.channel, subscription }),
    ),
);

export const makeRedisSubscriberStream = Effect.fn("RedisClientService.subscribeStream")(function* (
  options: RedisSubscriptionOptions,
) {
  const { channel } = options;
  const subscription = yield* acquireScopedRedisSubscription(options);
  const mailbox = yield* Mailbox.make<string, RedisError>();
  const onMessage = (receivedChannel: string, message: string) => {
    if (receivedChannel === channel) mailbox.unsafeOffer(message);
  };
  const onError = (error: Error) => {
    mailbox.unsafeDone(Exit.fail(redisSubscribeError("The Redis subscription failed.", error)));
  };

  subscription.on("message", onMessage);
  subscription.on("error", onError);
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      subscription.off("message", onMessage);
      subscription.off("error", onError);
    }).pipe(Effect.zipRight(mailbox.shutdown), Effect.asVoid),
  );

  return Mailbox.toStream(mailbox);
});

export const makeRedisBufferSubscriberStream = Effect.fn(
  "RedisClientService.subscribeBufferStream",
)(function* (options: RedisSubscriptionOptions) {
  const { channel } = options;
  const subscription = yield* acquireScopedRedisSubscription(options);
  const mailbox = yield* Mailbox.make<Buffer<ArrayBufferLike>, RedisError>();
  const encodedChannel = Buffer.from(channel);
  const onMessage = (
    receivedChannel: Buffer<ArrayBufferLike>,
    message: Buffer<ArrayBufferLike>,
  ) => {
    if (receivedChannel.equals(encodedChannel)) mailbox.unsafeOffer(message);
  };
  const onError = (error: Error) => {
    mailbox.unsafeDone(Exit.fail(redisSubscribeError("The Redis subscription failed.", error)));
  };

  subscription.on("messageBuffer", onMessage);
  subscription.on("error", onError);
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      subscription.off("messageBuffer", onMessage);
      subscription.off("error", onError);
    }).pipe(Effect.zipRight(mailbox.shutdown), Effect.asVoid),
  );

  return Mailbox.toStream(mailbox);
});
