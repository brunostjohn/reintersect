import type { PublishAppDevRelayBusOptions } from "./types";
import { Effect, Schema, Stream } from "effect";
import { RedisClientService } from "#services/redis";
import { appDevRelayReplicaChannel } from "./constants";
import { AppDevRelayBusMessageJsonSchema } from "./schemas";

export class AppDevRelayBus extends Effect.Service<AppDevRelayBus>()(
  "@reintersect/effect/AppDevRelayBus",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const channel = (replicaId: string) => redis.subscribe(appDevRelayReplicaChannel(replicaId));

      return {
        publish: Effect.fn("appDevRelayBus.publish")(function* ({
          replicaId,
          message,
        }: PublishAppDevRelayBusOptions) {
          const pubsub = yield* channel(replicaId);
          const encoded = yield* Schema.encode(AppDevRelayBusMessageJsonSchema)(message).pipe(
            Effect.orDie,
          );

          return yield* pubsub.publish(encoded);
        }),
        subscribe: Effect.fn("appDevRelayBus.subscribe")(function* (replicaId: string) {
          const pubsub = yield* channel(replicaId);
          const messages = yield* pubsub.subscribe;

          return messages.pipe(
            Stream.filterMap(Schema.decodeUnknownOption(AppDevRelayBusMessageJsonSchema)),
          );
        }),
      };
    }),
  },
) {}
