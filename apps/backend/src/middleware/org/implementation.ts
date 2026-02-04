import { Schema, Layer, Effect, Option } from "effect";
import { UnauthorizedError } from "@/errors";
import { PrismaService } from "@reintersect/database";
import { OrgAndMember, OrgMiddleware, OrgRpcMiddleware } from "./definition";
import { BetterAuth } from "@/services";
import { AuthMiddlewareImpl } from "../auth/implementation";
import { Headers as EffectHeaders } from "@effect/platform";

export const OrgMiddlewareImpl = (
  db: PrismaService,
  authMiddleware: ReturnType<typeof AuthMiddlewareImpl>,
) =>
  Effect.fn("org.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* authMiddleware({ headers });

      const org = yield* db.organization
        .findUnique({
          where: {
            id: session.activeOrganizationId,
          },
          include: {
            members: {
              where: {
                userId: user.id,
              },
            },
          },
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

      return yield* Schema.decodeUnknown(OrgAndMember)({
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
    },
    Effect.onError((error) => Effect.logDebug("Error in OrgMiddleware", { cause: error })),
  );

export const OrgMiddlewareLive = Layer.effect(
  OrgMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const auth = yield* BetterAuth;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const middleware = OrgMiddlewareImpl(db, authMiddleware);

    yield* Effect.logTrace("Creating OrgMiddleware");

    return middleware();
  }),
);

export const OrgRpcMiddlewareLive = Layer.effect(
  OrgRpcMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const auth = yield* BetterAuth;
    const authMiddleware = AuthMiddlewareImpl(auth);
    const middleware = OrgMiddlewareImpl(db, authMiddleware);

    return OrgRpcMiddleware.of(middleware);
  }),
);
