import type { Reactivity } from "@effect/experimental/Reactivity";
import type { SqlError } from "@effect/sql/SqlError";
import type { ConfigError } from "effect/ConfigError";
import type { Scope } from "effect/Scope";
import { PgClient } from "@effect/sql-pg";
import {
  bunRedisCache,
  EffectCache,
  EffectLogger,
  PgDrizzle,
  relations,
  type schema,
} from "@reintersect/database/drizzle";
import { Config, Context, Redacted } from "effect";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import Redis from "ioredis";
import { types } from "pg";

export const DrizzleClientLive: Layer.Layer<
  PgClient.PgClient,
  ConfigError | SqlError,
  Scope | Reactivity
> = Layer.effect(
  PgClient.PgClient,
  Effect.gen(function* () {
    const databaseUrl = yield* Config.redacted("DATABASE_URL");

    return yield* PgClient.make({
      url: databaseUrl,
      types: {
        getTypeParser: (typeId, format) => {
          if ([1184, 1114, 1082, 1186, 1231, 1115, 1185, 1187, 1182].includes(typeId)) {
            return (val: any) => val;
          }
          return types.getTypeParser(typeId, format);
        },
      },
    });
  }),
);

export type DrizzleService = PgDrizzle.EffectPgDatabase<typeof schema, typeof relations>;

export class Drizzle extends Context.Tag("@reintersect/effect/services/drizzle")<
  Drizzle,
  DrizzleService
>() {}

export const DrizzleLive = Layer.scoped(
  Drizzle,
  Effect.gen(function* () {
    const redisUrl = yield* Config.redacted("REDIS_URL");

    const redis = yield* Effect.acquireRelease(
      Effect.sync(() => new Redis(Redacted.value(redisUrl), { maxRetriesPerRequest: null })),
      (client) => Effect.tryPromise(() => client.quit()).pipe(Effect.ignore),
    );

    const cache = bunRedisCache({
      redis: { send: (command, args) => redis.call(command, [...args]) },
      global: true,
    });

    return yield* PgDrizzle.make<typeof schema, typeof relations>({ relations }).pipe(
      Effect.provide(EffectLogger.layer),
      Effect.provide(EffectCache.layerFromDrizzle(cache)),
      Effect.provide(PgDrizzle.DefaultServices),
    );
  }),
);
