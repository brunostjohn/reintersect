import { Config, Effect, Redacted } from "effect";
import { makeRedisCommands } from "#services/redis/commands";
import { makeRedisConnections } from "#services/redis/connection";
import { makeRedisPublisher } from "#services/redis/publisher";
import { makeRedisStringPubSub } from "#services/redis/schemaPubSub";
import { makeRedisStreamInfrastructure } from "#services/redis/stream/index";
import {
  makeRedisBufferSubscriberStream,
  makeRedisSubscriberStream,
} from "#services/redis/subscription";
import { makeRedisSynchronization } from "#services/redis/synchronization/index";

export type * from "#services/redis/streamTypes";
export type {
  RedisFiberInterrupt,
  RedisMutex,
  RedisOneShot,
  RedisSynchronization,
  RedisSynchronizationFailure,
} from "#services/redis/synchronization/types";
export type { RedisPubSub, RedisSchemaPubSub, RedisStringPubSub } from "#services/redis/types";
export { BUILD_IDENTITY, buildScopedKey } from "#services/redis/buildScope";

export class RedisClientService extends Effect.Service<RedisClientService>()(
  "@reintersect/backend/redis/RedisClientService",
  {
    scoped: Effect.gen(function* () {
      const redisUrl = yield* Config.redacted("REDIS_URL");

      const connections = yield* makeRedisConnections(Redacted.value(redisUrl));
      const commands = makeRedisCommands(connections);
      const { atomicTransition, stream, synchronizationMailbox } = makeRedisStreamInfrastructure(
        connections.io,
      );
      const synchronization = makeRedisSynchronization({
        atomicTransition,
        mailbox: synchronizationMailbox,
      });
      const subscribe = Effect.fn("RedisClientService.subscribe")((channel: string) =>
        Effect.succeed(
          makeRedisStringPubSub({
            ...makeRedisPublisher<string>(channel, connections.io),
            subscribe: makeRedisSubscriberStream({ channel, redis: connections.io }),
          }),
        ),
      );
      const subscribeBuffer = Effect.fn("RedisClientService.subscribeBuffer")((channel: string) =>
        Effect.succeed({
          ...makeRedisPublisher<Buffer<ArrayBufferLike>>(channel, connections.io),
          subscribe: makeRedisBufferSubscriberStream({ channel, redis: connections.io }),
        }),
      );

      return {
        ...commands,
        ...synchronization,
        getConnection: connections.io,
        stream,
        subscribe,
        subscribeBuffer,
      };
    }),
  },
) {}
