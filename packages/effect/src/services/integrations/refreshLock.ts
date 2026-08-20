import type { IntegrationProvider } from "@reintersect/database";
import type { RedisError } from "#errors/index";
import { Duration, Effect, Option } from "effect";
import {
  IntegrationProviderError,
  IntegrationRedisCause,
  IntegrationRefreshContendedCause,
} from "#errors/index";
import { RedisClientService } from "#services/redis";

const LOCK_WAIT_CEILING = Duration.seconds(20);

export interface RefreshLockOptions {
  readonly provider: IntegrationProvider;
  readonly memberId: string;
  readonly waitCeiling?: Duration.Duration;
}

const lockId = ({ provider, memberId }: RefreshLockOptions) =>
  `integration-refresh:${provider}:${memberId}`;

const redisFailure = (error: RedisError) =>
  new IntegrationProviderError({
    cause: new IntegrationRedisCause({ originalError: Option.some(error) }),
  });

export const refreshContended = () =>
  new IntegrationProviderError({
    cause: new IntegrationRefreshContendedCause({ originalError: Option.none() }),
  });

export const isRefreshContended = (error: IntegrationProviderError) =>
  error.cause._tag === "IntegrationRefreshContendedCause";

export const withRefreshLock = Effect.fn("integrations.refreshLock.with")(function* <A, E, R>(
  options: RefreshLockOptions,
  use: Effect.Effect<A, E, R>,
) {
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
