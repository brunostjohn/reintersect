import { FetchHttpClient, HttpApiClient } from "@effect/platform";
import { DevQueuesApi } from "@reintersect/backend/devClient";
import { Effect, Layer } from "effect";
import { API_URL } from "$lib/constants";
import { productHeaders } from "$lib/product";

const FetchLayer = FetchHttpClient.layer.pipe(
  Layer.provide(
    Layer.succeed(FetchHttpClient.RequestInit, {
      credentials: "include",
      headers: productHeaders(),
    }),
  ),
);

export const devQueuesClient = HttpApiClient.make(DevQueuesApi, { baseUrl: API_URL }).pipe(
  Effect.provide(FetchLayer),
);
