import { Effect, Stream } from "effect";
import { RedisClientService } from "#services/redis";

const refreshedChannel = (accountId: string) => `model-credentials:refreshed:${accountId}`;

export const publishCredentialsRefreshed = Effect.fn("userModelCredentials.publishRefreshed")(
  function* (accountId: string) {
    const redis = yield* RedisClientService;

    const channel = yield* redis.subscribe(refreshedChannel(accountId));

    yield* channel.publish(accountId);
  },
);

export const credentialRefreshes = (accountId: string) =>
  Stream.unwrapScoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const channel = yield* redis.subscribe(refreshedChannel(accountId));

      return yield* channel.subscribe;
    }),
  );
