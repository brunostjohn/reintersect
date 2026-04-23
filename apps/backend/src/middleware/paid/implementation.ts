import type { Headers as EffectHeaders } from "@effect/platform";
import { KeyValueStore } from "@effect/platform";
import { and, desc, eq, inArray, Subscription, sql } from "@reintersect/database/drizzle";
import { Drizzle, type DrizzleService, RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option, Schema } from "effect";
import { DbError, UnauthorizedError, UnpaidError } from "@/errors";
import { SessionSchema, UserSchema } from "@/middleware/auth/definition";
import { AuthMiddlewareImpl } from "@/middleware/auth/implementation";
import { MemberSchema, OrgSchema } from "@/middleware/org/definition";
import { OrgMiddlewareImpl } from "@/middleware/org/implementation";
import { Paid, PaidMiddleware, PaidRpcMiddleware } from "@/middleware/paid/definition";
import { BetterAuth } from "@/services";

const cachedPaidSchema = Schema.Struct({
  paid: Schema.Boolean,
  org: OrgSchema,
  member: MemberSchema,
  session: SessionSchema,
  user: UserSchema,
});

// biome-ignore lint/complexity/useMaxParams: middleware arguments
export const PaidMiddlewareImpl = (
  db: DrizzleService,
  redis: RedisClientService,
  kv: KeyValueStore.KeyValueStore,
  authMiddleware: ReturnType<typeof AuthMiddlewareImpl>,
  orgMiddleware: ReturnType<typeof OrgMiddlewareImpl>,
) =>
  Effect.fn("paid.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* authMiddleware({ headers });
      const { org, member } = yield* orgMiddleware({ headers });

      const paidCachedStore = kv.forSchema(cachedPaidSchema);
      const paidCached = yield* paidCachedStore
        .get(`reintersect::{paid}::${org.id}`)
        .pipe(Effect.mapError(() => new DbError({ message: "Failed to get paid cached" })));

      if (Option.isSome(paidCached)) {
        yield* Effect.annotateCurrentSpan("user.id", user.id);
        yield* Effect.annotateCurrentSpan("org.id", org.id);
        yield* Effect.annotateCurrentSpan("org.name", org.name);
        yield* Effect.annotateCurrentSpan("member.id", member.id);
        yield* Effect.annotateCurrentSpan("member.role", member.role);
        yield* Effect.annotateCurrentSpan("org.paid", true);
        return paidCached.value;
      }

      const prepared = yield* Effect.cached(
        Effect.succeed(
          db
            .select()
            .from(Subscription)
            .where(
              and(
                eq(Subscription.referenceId, sql.placeholder("orgId")),
                inArray(Subscription.status, ["active", "past_due"]),
              ),
            )
            .orderBy(desc(Subscription.createdAt))
            .limit(1)
            .prepare(),
        ),
      ).pipe(Effect.flatten);

      yield* prepared
        .execute({
          orgId: org.id,
          userId: user.id,
        })
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            (error) =>
              new UnpaidError({
                message: "Failed to find subscription",
              }),
          ),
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

      yield* redis.set(`reintersect::paid::${org.id}`, JSON.stringify(paid), {
        expire: Duration.hours(3),
      });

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

export const PaidMiddlewareLive = Layer.effect(
  PaidMiddleware,
  Effect.gen(function* () {
    const db = yield* Drizzle;
    const redis = yield* RedisClientService;
    const kv = yield* KeyValueStore.KeyValueStore;
    const auth = yield* BetterAuth;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const orgMiddleware = OrgMiddlewareImpl(db, redis, kv, authMiddleware);
    const middleware = PaidMiddlewareImpl(db, redis, kv, authMiddleware, orgMiddleware);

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
    const middleware = PaidMiddlewareImpl(db, redis, kv, authMiddleware, orgMiddleware);

    return PaidRpcMiddleware.of(middleware);
  }),
);
