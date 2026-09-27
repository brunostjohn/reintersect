import { FetchHttpClient, HttpApiClient } from "@effect/platform";
import { API_URL } from "@lib/constants";
import { ClientApi } from "@reintersect/backend/client";
import { Effect, Layer } from "effect";
import { transformClient } from "@/lib/effect/transformClient";

export class APIClient extends Effect.Service<APIClient>()(
  "@reintersect/dashboard/lib/effect/api/APIClient",
  {
    dependencies: [
      FetchHttpClient.layer.pipe(
        Layer.provide(
          Layer.succeed(FetchHttpClient.RequestInit, {
            credentials: "include",
            headers: { "x-reintersect-product": "mobile" },
          }),
        ),
      ),
    ],
    effect: HttpApiClient.make(ClientApi, {
      baseUrl: API_URL,
      transformClient,
    }),
  },
) {}
