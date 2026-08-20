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

export type * from "#services/redis/streamTypes";
export type { RedisPubSub, RedisSchemaPubSub, RedisStringPubSub } from "#services/redis/types";

export class RedisClientService extends Effect.Service<RedisClientService>()(
  "@reintersect/backend/redis/RedisClientService",
  {
    scoped: Effect.gen(function* () {
      const redisUrl = yield* Config.redacted("REDIS_URL");

      const connections = yield* makeRedisConnections(Redacted.value(redisUrl));
      const commands = makeRedisCommands(connections);
      const { stream } = makeRedisStreamInfrastructure(connections.io);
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
        getConnection: connections.io,
        stream,
        subscribe,
        subscribeBuffer,
      };
    }),
  },
) {}
