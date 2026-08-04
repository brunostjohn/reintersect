import { parseAuthorizationGrant } from "@reintersect/effect/schema";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CurrentPaid } from "#client";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { ModelRPC } from "#rpc";

export const ModelRPCLive = ModelRPC.toLayer(
  Effect.gen(function* () {
    const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      BeginOauth: Effect.fn("ModelRPCLive.BeginOauth")(function* ({ provider, preferredFlow }) {
        const { user } = yield* CurrentPaid;

        return yield* umc
          .beginOauth({ credentialsType: provider, userId: user.id, preferredFlow })
          .pipe(UserModelCredentials.refineModelOauthFailure);
      }),
      PollDeviceAuth: Effect.fn("ModelRPCLive.PollDeviceAuth")(function* ({ provider }) {
        const { user } = yield* CurrentPaid;

        return yield* umc
          .pollDeviceAuth({ credentialsType: provider, userId: user.id })
          .pipe(UserModelCredentials.refineModelOauthFailure);
      }),
      CompleteOauth: Effect.fn("ModelRPCLive.CompleteOauth")(function* ({ provider, grant }) {
        const { user } = yield* CurrentPaid;

        return yield* umc
          .completeOauth({
            credentialsType: provider,
            userId: user.id,
            grant: parseAuthorizationGrant(grant),
          })
          .pipe(UserModelCredentials.refineModelOauthFailure);
      }),
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
