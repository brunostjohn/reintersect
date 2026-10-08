import type { Headers as EffectHeaders } from "@effect/platform";
import type { UserProperties } from "@reintersect/effect/services";
import { HttpServerRequest } from "@effect/platform";
import { sql } from "@reintersect/database/drizzle";
import {
  AnalyticsService,
  Drizzle,
  MarketingService,
  RedisClientService,
} from "@reintersect/effect/services";
import { Cache, Data, Duration, Effect, Exit, Option } from "effect";

export const PRODUCT_HEADER = "x-reintersect-product";

export const PRODUCTS = ["web", "desktop", "mobile", "pwa"] as const;
export type Product = (typeof PRODUCTS)[number];

const isProduct = (value: string): value is Product =>
  (PRODUCTS as readonly string[]).includes(value);

const LOOPS_PRODUCT_PROPERTY = {
  desktop: "usesDesktop",
  mobile: "usesMobile",
  pwa: "usesWeb",
  web: "usesWeb",
} as const satisfies Record<Product, keyof UserProperties>;

const usageKey = (userId: string, product: Product) =>
  `reintersect::{productsUsed}::${userId}::${product}`;

const USAGE_CACHE_EXPIRY = Duration.days(30);

const USAGE_MEMORY_CACHE_CAPACITY = 10_000;

interface UsageCacheKey {
  readonly product: Product;
  readonly userId: string;
}

export class ProductUsage extends Effect.Service<ProductUsage>()(
  "@reintersect/backend/services/ProductUsage",
  {
    effect: Effect.gen(function* () {
      const db = yield* Drizzle;
      const redis = yield* RedisClientService;
      const analytics = yield* AnalyticsService;
      const marketing = yield* MarketingService;

      const propagate = Effect.fn("productUsage.propagate")(function* (
        userId: string,
        product: Product,
        productsUsed: readonly string[],
      ) {
        yield* analytics.identify({
          properties: { products_used: [...productsUsed] },
          subject: { userId },
        });

        yield* marketing
          .updateUserProperties({ userId, [LOOPS_PRODUCT_PROPERTY[product]]: true })
          .pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to propagate product usage to Loops", { cause }),
            ),
          );
      });

      const recordUncached = Effect.fn("productUsage.recordUncached")(function* ({
        product,
        userId,
      }: UsageCacheKey) {
        const cached = yield* redis.get(usageKey(userId, product)).pipe(
          Effect.map(Option.fromNullable),
          Effect.orElseSucceed(() => Option.none()),
        );
        if (Option.isSome(cached)) return;

        const written = yield* db.execute<{ productsUsed: string[] }>(sql`
          UPDATE "user"
          SET "productsUsed" = array_append("productsUsed", ${product})
          WHERE "id" = ${userId} AND NOT (${product} = ANY("productsUsed"))
          RETURNING "productsUsed"
        `);

        const [row] = written;
        if (row) yield* propagate(userId, product, row.productsUsed);

        yield* redis.set(usageKey(userId, product), "1", { expire: USAGE_CACHE_EXPIRY });
      });

      const usageCache = yield* Cache.makeWith({
        capacity: USAGE_MEMORY_CACHE_CAPACITY,
        lookup: recordUncached,
        timeToLive: (exit) => (Exit.isSuccess(exit) ? USAGE_CACHE_EXPIRY : Duration.zero),
      });

      const record = Effect.fn("productUsage.record")(
        function* (userId: string, product: Product) {
          yield* Effect.annotateCurrentSpan({ "product.name": product, "user.id": userId });

          yield* usageCache.get(Data.struct<UsageCacheKey>({ product, userId }));
        },
        (effect) =>
          effect.pipe(
            Effect.catchAllCause((cause) =>
              Effect.logWarning("Failed to record product usage", { cause }),
            ),
          ),
      );

      const recordFromHeaders = Effect.fn("productUsage.recordFromHeaders")(function* (
        userId: string,
        headersMaybe?: EffectHeaders.Headers,
      ) {
        const request = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest);

        const header = Option.fromNullable(
          headersMaybe?.[PRODUCT_HEADER] ?? Option.getOrUndefined(request)?.headers[PRODUCT_HEADER],
        );

        const product = header.pipe(
          Option.map((value) => value.toLowerCase()),
          Option.filter(isProduct),
        );

        if (Option.isNone(product)) return;

        yield* record(userId, product.value);
      });

      return { record, recordFromHeaders };
    }),
  },
) {}
