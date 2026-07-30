import type { Headers as EffectHeaders } from "@effect/platform";
import { KeyValueStore } from "@effect/platform";
import { and, desc, eq, gt, inArray, or, Subscription, sql } from "@reintersect/database/drizzle";
import {
  Drizzle,
  type DrizzleService,
  makeRedisKeyValueStoreKey,
  RedisClientService,
} from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option, Schema } from "effect";
import { DbError, UnauthorizedError, UnpaidError } from "#errors/index";
import { AuthMiddlewareImpl } from "#middleware/auth/implementation";
import { OrgMiddlewareImpl } from "#middleware/org/implementation";
import { Paid, PaidMiddleware, PaidRpcMiddleware } from "#middleware/paid/definition";
import { BILLABLE_SUBSCRIPTION_STATUSES, getTrialAwareCacheExpiry } from "#schema/index";
import { BetterAuth } from "#services/index";

const cachedPaidSchema = Schema.Struct({
  paid: Schema.Literal(true),
});

const PAID_CACHE_EXPIRY = Duration.hours(3);

const paidCacheKey = (orgId: string) => `reintersect::{paid}::${orgId}`;

export const getPaidCacheExpiry = (subscription: {
  status?: string | null;
  trialEnd?: Date | null;
}) => getTrialAwareCacheExpiry(subscription, PAID_CACHE_EXPIRY);

export const PaidMiddlewareImpl = (
  db: DrizzleService,
  redis: RedisClientService,
  kv: KeyValueStore.KeyValueStore,
  orgMiddleware: ReturnType<typeof OrgMiddlewareImpl>,
) => {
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

  return Effect.fn("paid.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { org, member, session, user } = yield* orgMiddleware({ headers });

      const paidCached = yield* paidCachedStore
        .get(paidCacheKey(org.id))
        .pipe(
          Effect.mapError(
            (originalError) => new DbError({ message: "Failed to get paid cached", originalError }),
          ),
        );

      if (Option.isNone(paidCached)) {
        const subscription = yield* preparedSubscriptionLookup
          .execute({
            orgId: org.id,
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
                makeRedisKeyValueStoreKey(paidCacheKey(org.id)),
                JSON.stringify({ paid: true }),
                { expire },
              ),
          }),
        );
      }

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

      return paid;
    },
    Effect.onError((error) => Effect.logDebug("Error in PaidMiddleware", { cause: error })),
  );
};

export const PaidMiddlewareLive = Layer.effect(
  PaidMiddleware,
  Effect.gen(function* () {
    const db = yield* Drizzle;
    const redis = yield* RedisClientService;
    const kv = yield* KeyValueStore.KeyValueStore;
    const auth = yield* BetterAuth;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const orgMiddleware = OrgMiddlewareImpl(db, redis, kv, authMiddleware);
    const middleware = PaidMiddlewareImpl(db, redis, kv, orgMiddleware);

    yield* Effect.logTrace("Creating OrgMiddleware");

    return middleware();
  }),
);

export const PaidRpcMiddlewareLive = Layer.effect(
  PaidRpcMiddleware,
  Effect.gen(function* () {
    const db = yield* Drizzle;
    const redis = yield* RedisClientService;
    const kv = yield* KeyValueStore.KeyValueStore;
    const auth = yield* BetterAuth;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const orgMiddleware = OrgMiddlewareImpl(db, redis, kv, authMiddleware);
    const middleware = PaidMiddlewareImpl(db, redis, kv, orgMiddleware);

    return PaidRpcMiddleware.of(middleware);
  }),
);
