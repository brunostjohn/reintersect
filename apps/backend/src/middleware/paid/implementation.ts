import type { Headers as EffectHeaders } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option, Schema } from "effect";
import { UnauthorizedError, UnpaidError } from "@/errors";
import { BetterAuth } from "@/services";
import { AuthMiddlewareImpl } from "../auth/implementation";
import { OrgMiddlewareImpl } from "../org/implementation";
import { Paid, PaidMiddleware, PaidRpcMiddleware } from "./definition";

export const PaidMiddlewareImpl = (
  db: PrismaService,
  authMiddleware: ReturnType<typeof AuthMiddlewareImpl>,
  orgMiddleware: ReturnType<typeof OrgMiddlewareImpl>,
) =>
  Effect.fn("paid.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* authMiddleware({ headers });
      const { org, member } = yield* orgMiddleware({ headers });

      yield* db.subscription
        .findFirst({
          where: {
            referenceId: org.id,
            status: {
              in: ["active", "past_due"],
            },
          },
          orderBy: {
            createdAt: "desc",
          },
          take: 1,
        })
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            () =>
              new UnpaidError({
                message: "Failed to find subscription",
              }),
          ),
        );

      return yield* Schema.decodeUnknown(Paid)({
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
    },
    Effect.onError((error) => Effect.logDebug("Error in PaidMiddleware", { cause: error })),
  );

export const PaidMiddlewareLive = Layer.effect(
  PaidMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const auth = yield* BetterAuth;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const orgMiddleware = OrgMiddlewareImpl(db, authMiddleware);
    const middleware = PaidMiddlewareImpl(db, authMiddleware, orgMiddleware);

    yield* Effect.logTrace("Creating OrgMiddleware");

    return middleware();
  }),
);

export const PaidRpcMiddlewareLive = Layer.effect(
  PaidRpcMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const auth = yield* BetterAuth;

    const authMiddleware = AuthMiddlewareImpl(auth);
    const orgMiddleware = OrgMiddlewareImpl(db, authMiddleware);
    const middleware = PaidMiddlewareImpl(db, authMiddleware, orgMiddleware);

    return PaidRpcMiddleware.of(middleware);
  }),
);
