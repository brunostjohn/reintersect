import type Redis from "ioredis";
import type {
  RedisStreamAtomicTransitionOptions,
  RedisStreamCommands,
} from "#services/redis/streamTypes";
import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";
import { makeRedisStreamCommands } from "./commands";
import {
  makeRedisStreamMailbox,
  makeRedisSynchronizationMailbox,
  redisStreamMailboxKey,
} from "./mailbox";
import { makeRedisStreamTransport } from "./transport";

export {
  REDIS_STREAM_MAILBOX_DESTROY_TTL,
  redisStreamMailboxKey,
} from "./mailbox";
export { REDIS_STREAM_MAILBOX_APPEND_SCRIPT } from "./scripts";

export const makeRedisStreamInfrastructure = (redis: Redis) => {
  const transport = makeRedisStreamTransport(redis);
  const stream: RedisStreamCommands = {
    ...makeRedisStreamCommands(transport),
    mailbox: makeRedisStreamMailbox(transport),
  };
  const atomicTransition = Effect.fn("RedisClientService.stream.atomicTransition")(function* ({
    mailboxId,
    script,
    arguments: arguments_,
  }: RedisStreamAtomicTransitionOptions) {
    const generation = yield* Effect.sync(createId);

    return yield* transport.eval({
      key: redisStreamMailboxKey(mailboxId),
      script,
      arguments: [...arguments_, generation],
    });
  });
  const synchronizationMailbox = makeRedisSynchronizationMailbox(transport);

  return { stream, atomicTransition, synchronizationMailbox };
};
