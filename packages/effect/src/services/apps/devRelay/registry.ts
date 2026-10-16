import type { AppDevRelayClaim } from "./types";
import { Duration, Effect, Option, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { redisGetError, redisSetError } from "#services/redis/errors";
import { APP_DEV_RELAY_REGISTRY_TTL, appDevRelayRegistryKey } from "./constants";
import { AppDevRelayRegistryEntryJsonSchema } from "./schemas";

const REFRESH_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if current == ARGV[1] then
  return redis.call("EXPIRE", KEYS[1], ARGV[2])
end
if not current then
  redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[2])
  return 1
end
return 0
`;

const RELEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

const TTL_SECONDS = Duration.toSeconds(APP_DEV_RELAY_REGISTRY_TTL);

const encodeEntry = ({ replicaId, connectionId }: AppDevRelayClaim) =>
  Schema.encode(AppDevRelayRegistryEntryJsonSchema)({ replicaId, connectionId }).pipe(Effect.orDie);

const decodeEntry = (value: string | null) =>
  Option.fromNullable(value).pipe(
    Option.flatMap(Schema.decodeUnknownOption(AppDevRelayRegistryEntryJsonSchema)),
  );

export class AppDevRelayRegistry extends Effect.Service<AppDevRelayRegistry>()(
  "@reintersect/effect/AppDevRelayRegistry",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const io = redis.getConnection;

      const runScript = (source: string) => (claim: AppDevRelayClaim) =>
        encodeEntry(claim).pipe(
          Effect.flatMap((value) =>
            Effect.tryPromise({
              try: () =>
                io.eval(source, 1, appDevRelayRegistryKey(claim.installId), value, TTL_SECONDS),
              catch: (error) => redisSetError("Failed to update the dev relay registry.", error),
            }),
          ),
          Effect.map((applied) => applied === 1),
        );

      return {
        claim: Effect.fn("appDevRelayRegistry.claim")(function* (claim: AppDevRelayClaim) {
          const value = yield* encodeEntry(claim);

          const previous = yield* Effect.tryPromise({
            try: () =>
              io.set(appDevRelayRegistryKey(claim.installId), value, "EX", TTL_SECONDS, "GET"),
            catch: (error) => redisSetError("Failed to claim the dev relay registry entry.", error),
          });

          return decodeEntry(previous);
        }),
        refresh: Effect.fn("appDevRelayRegistry.refresh")(runScript(REFRESH_SCRIPT)),
        release: Effect.fn("appDevRelayRegistry.release")(runScript(RELEASE_SCRIPT)),
        lookup: Effect.fn("appDevRelayRegistry.lookup")(function* (installId: string) {
          const value = yield* Effect.tryPromise({
            try: () => io.get(appDevRelayRegistryKey(installId)),
            catch: (error) => redisGetError("Failed to read the dev relay registry.", error),
          });

          return decodeEntry(value);
        }),
      };
    }),
  },
) {}
