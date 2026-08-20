import type { ModelProvider } from "@reintersect/database";
import type { RedisError } from "#errors/index";
import { Duration, Effect, Option } from "effect";
import {
  UserModelCredentialsProviderError,
  UserModelCredentialsRedisCause,
  UserModelCredentialsRefreshContendedCause,
} from "#errors/index";
import { RedisClientService } from "#services/redis";

const LOCK_WAIT_CEILING = Duration.seconds(20);

export interface RefreshLockOptions {
  readonly provider: ModelProvider;
  readonly userId: string;
  readonly waitCeiling?: Duration.Duration;
}

const lockId = ({ provider, userId }: RefreshLockOptions) => `model-refresh:${provider}:${userId}`;

const redisFailure = (error: RedisError) =>
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsRedisCause({ originalError: Option.some(error) }),
  });

export const refreshContended = () =>
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsRefreshContendedCause({ originalError: Option.none() }),
  });

export const isRefreshContended = (error: UserModelCredentialsProviderError) =>
  error.cause._tag === "UserModelCredentialsRefreshContendedCause";

export const withRefreshLock = Effect.fn("userModelCredentials.refreshLock.with")(function* <
  A,
  E,
  R,
>(options: RefreshLockOptions, use: Effect.Effect<A, E, R>) {
  const redis = yield* RedisClientService;

  const mutex = redis.synchronizedMutex(lockId(options));

  return yield* Effect.scoped(
    Effect.gen(function* () {
      yield* mutex.awaitLock.pipe(
        Effect.timeout(options.waitCeiling ?? LOCK_WAIT_CEILING),
        Effect.catchTags({
          RedisError: (error) => Effect.fail(redisFailure(error)),
          TimeoutException: () => Effect.fail(refreshContended()),
          ParseError: Effect.die,
        }),
      );

      return yield* use;
    }),
  );
});
