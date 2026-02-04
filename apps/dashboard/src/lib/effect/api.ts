import { FetchHttpClient } from "@effect/platform";
import { Effect, Layer } from "effect";
import { Api } from "@reintersect/backend/client";
import { HttpApiClient } from "@effect/platform";
import { API_URL } from "../constants";

export class APIClient extends Effect.Service<APIClient>()(
  "@reintersect/dashboard/lib/effect/api/APIClient",
  {
    dependencies: [
      FetchHttpClient.layer.pipe(
        Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
      ),
    ],
    effect: HttpApiClient.make(Api, {
      baseUrl: API_URL,
    }),
  },
) {}
