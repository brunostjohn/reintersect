import type { Headers as EffectHeaders } from "@effect/platform";
import { KeyValueStore } from "@effect/platform";
import { and, desc, eq, gt, inArray, or, Subscription, sql } from "@reintersect/database/drizzle";
import {
  Drizzle,
  type DrizzleService,
  makeRedisKeyValueStoreKey,
  RedisClientService,
} from "@reintersect/effect/services";
import { Cache, Duration, Effect, Either, Exit, Layer, Option, Schema } from "effect";
import { DbError, UnauthorizedError, UnpaidError } from "#errors/index";
import { AuthMiddlewareImpl } from "#middleware/auth/implementation";
import { makeOrgAndMemberCache, OrgMiddlewareImpl } from "#middleware/org/implementation";
import { Paid, PaidMiddleware, PaidRpcMiddleware } from "#middleware/paid/definition";
import { BILLABLE_SUBSCRIPTION_STATUSES, getTrialAwareCacheExpiry } from "#schema/index";
import { BetterAuth, ProductUsage } from "#services/index";

const cachedPaidSchema = Schema.Struct({
  paid: Schema.Literal(true),
});

const PAID_CACHE_EXPIRY = Duration.hours(3);
const PAID_MEMORY_CACHE_CAPACITY = 2048;
const PAID_MEMORY_CACHE_TTL = Duration.seconds(30);

const paidCacheKey = (orgId: string) => `reintersect::{paid}::${orgId}`;

export const getPaidCacheExpiry = (subscription: {
  status?: string | null;
  trialEnd?: Date | null;
}) => getTrialAwareCacheExpiry(subscription, PAID_CACHE_EXPIRY);

interface PaidResolverOptions {
  readonly db: DrizzleService;
  readonly kv: KeyValueStore.KeyValueStore;
  readonly redis: RedisClientService;
}

const makePaidResolver = ({ db, kv, redis }: PaidResolverOptions) => {
  const paidCachedStore = kv.forSchema(cachedPaidSchema);
  const preparedSubscriptionLookup = db
    .select()
    .from(Subscription)
    .where(
      and(
        eq(Subscription.referenceId, sql.placeholder("orgId")),
        or(
          inArray(Subscription.status, [...BILLABLE_SUBSCRIPTION_STATUSES]),
          and(
            eq(Subscription.status, "trialing"),
            gt(Subscription.trialEnd, sql.placeholder("now")),
          ),
        ),
      ),
    )
    .orderBy(desc(Subscription.createdAt))
    .limit(1)
    .prepare();

  return Effect.fn(function* (orgId: string) {
    const paidCached = yield* paidCachedStore
      .get(paidCacheKey(orgId))
      .pipe(
        Effect.mapError(
          (originalError) => new DbError({ message: "Failed to get paid cached", originalError }),
        ),
      );

    if (Option.isSome(paidCached)) {
      return "redis" as const;
    }

    const subscription = yield* preparedSubscriptionLookup
      .execute({
        orgId,
        now: new Date(),
      })
      .pipe(
        Effect.map((rows) => rows[0]),
        Effect.andThen(Option.fromNullable),
        Effect.mapError(
          (_error) =>
            new UnpaidError({
              message: "Failed to find subscription",
            }),
        ),
      );

    yield* getPaidCacheExpiry(subscription).pipe(
      Option.match({
        onNone: () => Effect.void,
        onSome: (expire) =>
          redis.set(
            makeRedisKeyValueStoreKey(paidCacheKey(orgId)),
            JSON.stringify({ paid: true }),
            {
              expire,
            },
          ),
      }),
    );

    return "miss" as const;
  });
};

export const makePaidCache = Effect.gen(function* () {
  const db = yield* Drizzle;
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  return yield* Cache.makeWith({
    capacity: PAID_MEMORY_CACHE_CAPACITY,
    lookup: makePaidResolver({ db, kv, redis }),
    timeToLive: (exit) => (Exit.isSuccess(exit) ? PAID_MEMORY_CACHE_TTL : Duration.zero),
  });
});

export type PaidCache = Effect.Effect.Success<typeof makePaidCache>;

interface PaidMiddlewareOptions {
  readonly isPaid: (orgId: string) => ReturnType<PaidCache["getEither"]>;
  readonly orgMiddleware: ReturnType<typeof OrgMiddlewareImpl>;
}

export const PaidMiddlewareImpl = ({ isPaid, orgMiddleware }: PaidMiddlewareOptions) =>
  Effect.fn("paid.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { org, member, session, user } = yield* orgMiddleware({ headers });

      const paidCacheSource = yield* isPaid(org.id).pipe(
        Effect.map(Either.getOrElse(() => "memory" as const)),
      );

      const paid = yield* Schema.decodeUnknown(Paid)({
        paid: true,
        org,
        member,
        session,
        user,
      }).pipe(
        Effect.mapError(
          (error) =>
            new UnauthorizedError({
              message: "Failed to decode paid",
              cause: error,
            }),
        ),
      );

      yield* Effect.annotateCurrentSpan("user.id", user.id);
      yield* Effect.annotateCurrentSpan("org.id", org.id);
      yield* Effect.annotateCurrentSpan("org.name", org.name);
      yield* Effect.annotateCurrentSpan("member.id", member.id);
      yield* Effect.annotateCurrentSpan("member.role", member.role);
      yield* Effect.annotateCurrentSpan("org.paid", true);
      yield* Effect.annotateCurrentSpan("org.paid_cache", paidCacheSource);

      return paid;
    },
    Effect.onError((error) => Effect.logDebug("Error in PaidMiddleware", { cause: error })),
  );

export const PaidMiddlewareLive = Layer.effect(
  PaidMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const orgCache = yield* makeOrgAndMemberCache;
    const paidCache = yield* makePaidCache;
    const productUsage = yield* ProductUsage;

    const middleware = PaidMiddlewareImpl({
      isPaid: (orgId) => paidCache.getEither(orgId),
      orgMiddleware: OrgMiddlewareImpl(AuthMiddlewareImpl(auth, productUsage), (key) =>
        orgCache.get(key),
      ),
    });

    yield* Effect.logTrace("Creating OrgMiddleware");

    return middleware();
  }),
);

export const PaidRpcMiddlewareLive = Layer.effect(
  PaidRpcMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const orgCache = yield* makeOrgAndMemberCache;
    const paidCache = yield* makePaidCache;
    const productUsage = yield* ProductUsage;

    const middleware = PaidMiddlewareImpl({
      isPaid: (orgId) => paidCache.getEither(orgId),
      orgMiddleware: OrgMiddlewareImpl(AuthMiddlewareImpl(auth, productUsage), (key) =>
        orgCache.get(key),
      ),
    });

    return PaidRpcMiddleware.of(middleware);
  }),
);
