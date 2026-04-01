import { type Headers as EffectHeaders, KeyValueStore } from "@effect/platform";
import { sql } from "@reintersect/database/drizzle";
import { Drizzle, type DrizzleService, RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option, Schema } from "effect";
import { DbError, UnauthorizedError } from "@/errors";
import { AuthMiddlewareImpl } from "@/middleware/auth/implementation";
import { OrgAndMember, OrgMiddleware, OrgRpcMiddleware } from "@/middleware/org/definition";
import { BetterAuth } from "@/services";

export const OrgMiddlewareImpl = (
  db: DrizzleService,
  redis: RedisClientService,
  kv: KeyValueStore.KeyValueStore,
  authMiddleware: ReturnType<typeof AuthMiddlewareImpl>,
) =>
  Effect.fn("org.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* authMiddleware({ headers });

      if (!session.activeOrganizationId) {
        return yield* Effect.fail(
          new UnauthorizedError({ message: "No active organization found" }),
        );
      }

      const orgCachedStore = kv.forSchema(OrgAndMember);
      const orgCached = yield* orgCachedStore
        .get(`reintersect::{orgForUser}::${session.activeOrganizationId}::${user.id}`)
        .pipe(
          Effect.tapError((error) => Effect.logDebug("Error in OrgMiddleware", { cause: error })),
          Effect.mapError(
            (originalError) => new DbError({ message: "Failed to get org cached", originalError }),
          ),
        );

      if (Option.isSome(orgCached)) {
        return orgCached.value;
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
          orgId: session.activeOrganizationId,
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

      yield* Effect.logTrace("Organization and member found", { org, member: org.members[0]! });

      const found = yield* Schema.decodeUnknown(OrgAndMember)({
        org,
        member: org.members[0]!,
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

      yield* redis.set(
        `reintersect::{orgForUser}::${session.activeOrganizationId}::${user.id}`,
        JSON.stringify(found),
        {
          expire: Duration.hours(3),
        },
      );

      return found;
    },
    Effect.onError((error) => Effect.logDebug("Error in OrgMiddleware", { cause: error })),
  );

export const OrgMiddlewareLive = Layer.effect(
  OrgMiddleware,
  Effect.gen(function* () {
    const db = yield* Drizzle;
    const auth = yield* BetterAuth;
    const redis = yield* RedisClientService;
    const kv = yield* KeyValueStore.KeyValueStore;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const middleware = OrgMiddlewareImpl(db, redis, kv, authMiddleware);

    yield* Effect.logTrace("Creating OrgMiddleware");

    return middleware();
  }),
);

export const OrgRpcMiddlewareLive = Layer.effect(
  OrgRpcMiddleware,
  Effect.gen(function* () {
    const db = yield* Drizzle;
    const auth = yield* BetterAuth;
    const redis = yield* RedisClientService;
    const kv = yield* KeyValueStore.KeyValueStore;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const middleware = OrgMiddlewareImpl(db, redis, kv, authMiddleware);

    return OrgRpcMiddleware.of(middleware);
  }),
);
