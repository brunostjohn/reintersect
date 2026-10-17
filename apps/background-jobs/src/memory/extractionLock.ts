import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect } from "effect";

const MUTEX_WAIT = Duration.seconds(20);

export interface MemoryExtractionLockOptions<A, E, R> {
  readonly key: string;
  readonly onBusy: Effect.Effect<A, E, R>;
  readonly run: Effect.Effect<A, E, R>;
}

export const withMemoryExtractionLock = <A, E, R>({
  key,
  onBusy,
  run,
}: MemoryExtractionLockOptions<A, E, R>) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    const locked = yield* redis.synchronizedMutex(key).awaitLock.pipe(
      Effect.timeout(MUTEX_WAIT),
      Effect.as(true),
      Effect.catchTag("TimeoutException", () => Effect.succeed(false)),
    );

    return yield* Effect.if(locked, { onTrue: () => run, onFalse: () => onBusy });
  }).pipe(Effect.scoped);
