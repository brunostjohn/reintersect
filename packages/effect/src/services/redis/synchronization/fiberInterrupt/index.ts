import type {
  RedisFiberInterrupt,
  RedisSynchronizationAdapter,
} from "#services/redis/synchronization/types";
import { createId } from "@paralleldrive/cuid2";
import { makeRedisSignal } from "#services/redis/synchronization/signal/index";

export const makeRedisFiberInterrupt = (
  adapter: RedisSynchronizationAdapter,
  id: string = createId(),
): RedisFiberInterrupt => {
  const signal = makeRedisSignal({ adapter, id, kind: "fiber-interrupt" });

  return {
    id,
    attachFiber: signal.attachFiber,
    interrupt: signal.send,
  };
};
