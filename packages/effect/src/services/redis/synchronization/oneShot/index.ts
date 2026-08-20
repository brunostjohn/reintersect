import type {
  RedisOneShot,
  RedisSynchronizationAdapter,
} from "#services/redis/synchronization/types";
import { createId } from "@paralleldrive/cuid2";
import { makeRedisSignal } from "#services/redis/synchronization/signal/index";

export const makeRedisOneShot = (
  adapter: RedisSynchronizationAdapter,
  id: string = createId(),
): RedisOneShot => {
  const signal = makeRedisSignal({ adapter, id, kind: "one-shot" });

  return {
    id,
    await: signal.awaitSignal,
    send: signal.send,
  };
};
