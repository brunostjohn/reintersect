import type {
  RedisSynchronization,
  RedisSynchronizationAdapter,
} from "#services/redis/synchronization/types";
import { makeRedisFiberInterrupt } from "./fiberInterrupt";
import { makeRedisMutex } from "./mutex";
import { makeRedisOneShot } from "./oneShot";

export const makeRedisSynchronization = (
  adapter: RedisSynchronizationAdapter,
): RedisSynchronization => ({
  synchronizedMutex: (id, options) => makeRedisMutex({ adapter, id, ...options }),
  synchronizedFiberInterrupt: (id) => makeRedisFiberInterrupt(adapter, id),
  oneShot: (id) => makeRedisOneShot(adapter, id),
});

export type {
  RedisFiberInterrupt,
  RedisMutex,
  RedisOneShot,
  RedisSynchronization,
  RedisSynchronizationFailure,
} from "#services/redis/synchronization/types";
