import type { Headers as EffectHeaders } from "@effect/platform";
import { Effect, Layer, Schema } from "effect";
import { UnauthorizedError } from "#errors/index";
import { AuthMiddleware, AuthRpcMiddleware, SessionAndUser } from "#middleware/auth/definition";
import { BetterAuth, ProductUsage } from "#services/index";

export const AuthMiddlewareImpl = (auth: BetterAuth, productUsage?: ProductUsage) =>
  Effect.fn("auth.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* auth.session.get(headers);

      //yield* Effect.logTrace("Session and user found", { session, user });

      const result = yield* Schema.decodeUnknown(SessionAndUser)({
        session,
        user,
      }).pipe(
        Effect.onError((error) =>
          Effect.logDebug("Error in AuthMiddleware parse", { cause: error }),
        ),
        Effect.mapError(
          (error) =>
            new UnauthorizedError({
              message: "Failed to decode session and user",
              cause: error,
            }),
        ),
      );

      yield* Effect.annotateCurrentSpan("user.id", result.user.id);

      if (productUsage) {
        yield* productUsage.recordFromHeaders(result.user.id, headers).pipe(Effect.forkDaemon);
      }

      return result;
    },
    Effect.onError((error) => Effect.logDebug("Error in AuthMiddleware", { cause: error })),
  );

export const AuthMiddlewareLive = Layer.effect(
  AuthMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const productUsage = yield* ProductUsage;

    const middlware = AuthMiddlewareImpl(auth, productUsage);

    yield* Effect.logTrace("Creating AuthMiddleware");

    return middlware();
  }),
);

export const AuthRpcMiddlewareLive = Layer.effect(
  AuthRpcMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const productUsage = yield* ProductUsage;

    const middleware = AuthMiddlewareImpl(auth, productUsage);

    return AuthRpcMiddleware.of(middleware);
  }),
);
