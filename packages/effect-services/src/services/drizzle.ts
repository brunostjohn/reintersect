import type { Reactivity } from "@effect/experimental/Reactivity";
import type { SqlError } from "@effect/sql/SqlError";
import type { ConfigError } from "effect/ConfigError";
import type { Scope } from "effect/Scope";
import { PgClient } from "@effect/sql-pg";
import {
  EffectCache,
  EffectLogger,
  PgDrizzle,
  relations,
  type schema,
  upstashCache,
} from "@reintersect/database/drizzle";
import { Config, Context, Redacted } from "effect";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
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

export class Drizzle extends Context.Tag("@reintersect/effect-services/services/drizzle")<
  Drizzle,
  DrizzleService
>() {}

export const DrizzleLive = Layer.effect(
  Drizzle,
  Effect.gen(function* () {
    const url = yield* Config.redacted("UPSTASH_REDIS_REST_URL");
    const token = yield* Config.redacted("UPSTASH_REDIS_REST_TOKEN");

    const cache = upstashCache({
      url: Redacted.value(url),
      token: Redacted.value(token),
    });

    return yield* PgDrizzle.make<typeof schema, typeof relations>({ relations }).pipe(
      Effect.provide(EffectLogger.layer),
      Effect.provide(EffectCache.layerFromDrizzle(cache)),
      Effect.provide(PgDrizzle.DefaultServices),
    );
  }),
);
