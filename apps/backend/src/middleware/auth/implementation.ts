import { UnauthorizedError } from "@/errors";
import { Schema, Layer, Effect } from "effect";
import { SessionAndUser, AuthMiddleware, AuthRpcMiddleware } from "./definition";
import { BetterAuth } from "@/services";
import { Headers as EffectHeaders } from "@effect/platform";

export const AuthMiddlewareImpl = (auth: BetterAuth) =>
  Effect.fn("auth.middleware.impl")(
    function* ({ headers }: { headers?: EffectHeaders.Headers } = {}) {
      const { session, user } = yield* auth.session.get(headers);

      yield* Effect.logTrace("Session and user found", { session, user });

      return yield* Schema.decodeUnknown(SessionAndUser)({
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
    },
    Effect.onError((error) => Effect.logDebug("Error in AuthMiddleware", { cause: error })),
  );

export const AuthMiddlewareLive = Layer.effect(
  AuthMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const middlware = AuthMiddlewareImpl(auth);

    yield* Effect.logTrace("Creating AuthMiddleware");

    return middlware();
  }),
);

export const AuthRpcMiddlewareLive = Layer.effect(
  AuthRpcMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const middleware = AuthMiddlewareImpl(auth);

    return AuthRpcMiddleware.of(middleware);
  }),
);
