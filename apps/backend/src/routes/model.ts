import { GenericError } from "@reintersect/effect/errors";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CurrentPaid } from "#client";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { ModelRPC } from "#rpc";

export const ModelRPCLive = ModelRPC.toLayer(
  Effect.gen(function* () {
    const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      BeginOauth: Effect.fn("ModelRPCLive.BeginOauth")(function* ({ provider }) {
        const { user } = yield* CurrentPaid;

        const { authoriseUrl, pkce } = yield* umc
          .beginOauth({ credentialsType: provider, userId: user.id })
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to begin OAuth" })));

        return { pkce, authoriseUrl: authoriseUrl.toString() };
      }),
      CompleteOauth: Effect.fn("ModelRPCLive.CompleteOauth")(function* ({
        provider,
        callbackUrl: callbackUrlString,
        pkce,
      }) {
        const { user } = yield* CurrentPaid;

        yield* umc
          .completeOauth({
            credentialsType: provider,
            userId: user.id,
            pkce,
            callbackUrl: new URL(callbackUrlString),
          })
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to complete OAuth" })));
      }),
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
