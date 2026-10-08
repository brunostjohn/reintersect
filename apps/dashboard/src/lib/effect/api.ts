import { FetchHttpClient, HttpApiClient } from "@effect/platform";
import { ClientApi } from "@reintersect/backend/client";
import { Effect, Layer } from "effect";
import { API_URL } from "$lib/constants";
import { productHeaders, withProductHeader } from "$lib/product";

export class APIClient extends Effect.Service<APIClient>()(
  "@reintersect/dashboard/lib/effect/api/APIClient",
  {
    dependencies: [
      FetchHttpClient.layer.pipe(
        Layer.provide(
          Layer.succeed(FetchHttpClient.RequestInit, {
            credentials: "include",
            headers: productHeaders(),
          }),
        ),
      ),
    ],
    effect: HttpApiClient.make(ClientApi, {
      baseUrl: API_URL,
      transformClient: withProductHeader,
    }),
  },
) {}
