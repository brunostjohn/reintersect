import type { SessionSchema, UserSchema } from "#middleware/auth/definition";
import { type Headers as EffectHeaders, KeyValueStore } from "@effect/platform";
import { sql } from "@reintersect/database/drizzle";
import { CurrentProduct, normalizeProduct, PRODUCT_HEADER } from "@reintersect/effect/product";
import {
  Drizzle,
  type DrizzleService,
  makeRedisKeyValueStoreKey,
  RedisClientService,
} from "@reintersect/effect/services";
import {
  Array,
  Cache,
  Data,
  Duration,
  Effect,
  Equal,
  Exit,
  FiberRef,
  Hash,
  Layer,
  Option,
  Schema,
} from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { AuthMiddlewareImpl } from "#middleware/auth/implementation";
import { orgAndMemberCacheKey } from "#middleware/org/cache";
import { OrgAndMember, OrgMiddleware, OrgRpcMiddleware } from "#middleware/org/definition";
import { BetterAuth, ProductUsage } from "#services/index";

const ORG_CACHE_EXPIRY = Duration.hours(3);
const ORG_MEMORY_CACHE_CAPACITY = 2048;
const ORG_MEMORY_CACHE_TTL = Duration.seconds(30);

class OrgCacheKey extends Data.Class<{
  readonly cacheKey: string;
  readonly organizationId: string;
  readonly session: typeof SessionSchema.Type;
  readonly user: typeof UserSchema.Type;
}> {
  [Hash.symbol]() {
    return Hash.string(this.cacheKey);
  }

  [Equal.symbol](that: unknown) {
    return that instanceof OrgCacheKey && this.cacheKey === that.cacheKey;
  }
}

interface OrgAndMemberResolverOptions {
  readonly db: DrizzleService;
  readonly kv: KeyValueStore.KeyValueStore;
  readonly redis: RedisClientService;
}

export const makeOrgAndMemberResolver = ({ db, kv, redis }: OrgAndMemberResolverOptions) => {
  const orgCachedStore = kv.forSchema(OrgAndMember);

  return Effect.fn(function* ({ cacheKey, organizationId, session, user }: OrgCacheKey) {
    const orgCached = yield* orgCachedStore.get(cacheKey).pipe(
      Effect.tapError((error) => Effect.logDebug("Error in OrgMiddleware", { cause: error })),
      Effect.mapError(
        (originalError) => new DbError({ message: "Failed to get org cached", originalError }),
      ),
    );
    const ownCached = Option.filter(
      orgCached,
      (cached) =>
        cached.user.id === user.id &&
        cached.member.userId === user.id &&
        cached.org.id === organizationId &&
        cached.member.organizationId === organizationId,
    );

    yield* Effect.logError("Ignored a cached organization that belongs to another member", {
      organizationId,
      userId: user.id,
    }).pipe(Effect.when(() => Option.isSome(orgCached) && Option.isNone(ownCached)));

    if (Option.isSome(ownCached)) {
      return ownCached.value;
    }

    const prepared = yield* Effect.cached(
      Effect.succeed(
        db.query.Organization.findFirst({
          where: {
            id: sql.placeholder("orgId"),
          },
          with: {
            members: {
              where: {
                userId: sql.placeholder("userId"),
              },
            },
          },
        }).prepare(),
      ),
    ).pipe(Effect.flatten);

    const org = yield* prepared
      .execute({
        orgId: organizationId,
        userId: user.id,
      })
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.mapError(
          (error) =>
            new UnauthorizedError({
              message: "Failed to find organization",
              cause: error,
            }),
        ),
      );
    const member = yield* Array.findFirst(org.members, ({ deactivated }) => !deactivated).pipe(
      Effect.orElseFail(
        () => new UnauthorizedError({ message: "No active membership in the organization" }),
      ),
    );

    yield* Effect.logTrace("Organization and member found", { org, member });

    const found = yield* Schema.decodeUnknown(OrgAndMember)({
      org,
      member,
      session,
      user,
    }).pipe(
      Effect.onError((error) => Effect.logDebug("Error in parse", { cause: error })),
      Effect.mapError(
        (error) =>
          new UnauthorizedError({
            message: "Failed to decode organization and member",
            cause: error,
          }),
      ),
    );

    yield* redis.set(makeRedisKeyValueStoreKey(cacheKey), JSON.stringify(found), {
      expire: ORG_CACHE_EXPIRY,
    });

    return found;
  });
};

export type OrgAndMemberResolver = ReturnType<typeof makeOrgAndMemberResolver>;

export const makeOrgAndMemberCache = Effect.gen(function* () {
  const db = yield* Drizzle;
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  return yield* Cache.makeWith({
    capacity: ORG_MEMORY_CACHE_CAPACITY,
    lookup: makeOrgAndMemberResolver({ db, kv, redis }),
    timeToLive: (exit) => (Exit.isSuccess(exit) ? ORG_MEMORY_CACHE_TTL : Duration.zero),
  });
});

export const OrgMiddlewareImpl = (
  authMiddleware: ReturnType<typeof AuthMiddlewareImpl>,
  resolveOrgAndMember: OrgAndMemberResolver,
) =>
  Effect.fn("org.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* authMiddleware({ headers });

      if (!session.activeOrganizationId) {
        return yield* new UnauthorizedError({ message: "No active organization found" });
      }

      const found = yield* resolveOrgAndMember(
        new OrgCacheKey({
          cacheKey: orgAndMemberCacheKey(session.activeOrganizationId, user.id),
          organizationId: session.activeOrganizationId,
          session,
          user,
        }),
      );

      yield* Effect.annotateCurrentSpan("user.id", user.id);
      yield* Effect.annotateCurrentSpan("org.id", found.org.id);
      yield* Effect.annotateCurrentSpan("org.name", found.org.name);
      yield* Effect.annotateCurrentSpan("member.id", found.member.id);
      yield* Effect.annotateCurrentSpan("member.role", found.member.role);

      const product = headers
        ? normalizeProduct(headers[PRODUCT_HEADER])
        : yield* FiberRef.get(CurrentProduct);
      yield* FiberRef.set(CurrentProduct, product);

      return new OrgAndMember({ ...found, product });
    },
    Effect.onError((error) => Effect.logDebug("Error in OrgMiddleware", { cause: error })),
  );

export const OrgMiddlewareLive = Layer.effect(
  OrgMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const cache = yield* makeOrgAndMemberCache;
    const productUsage = yield* ProductUsage;

    const middleware = OrgMiddlewareImpl(AuthMiddlewareImpl(auth, productUsage), (key) =>
      cache.get(key),
    );

    yield* Effect.logTrace("Creating OrgMiddleware");

    return middleware();
  }),
);

export const OrgRpcMiddlewareLive = Layer.effect(
  OrgRpcMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const cache = yield* makeOrgAndMemberCache;
    const productUsage = yield* ProductUsage;

    const middleware = OrgMiddlewareImpl(AuthMiddlewareImpl(auth, productUsage), (key) =>
      cache.get(key),
    );

    return OrgRpcMiddleware.of(middleware);
  }),
);
