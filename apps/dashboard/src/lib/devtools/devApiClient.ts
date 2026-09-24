import type { HttpApi, HttpApiGroup } from "@effect/platform";
import { FetchHttpClient, HttpApiClient } from "@effect/platform";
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

export const makeDevApiClient = <
  ApiId extends string,
  Groups extends HttpApiGroup.HttpApiGroup.Any,
  ApiError,
  ApiR,
>(
  api: HttpApi.HttpApi<ApiId, Groups, ApiError, ApiR>,
) => HttpApiClient.make(api, { baseUrl: API_URL }).pipe(Effect.provide(FetchLayer));
