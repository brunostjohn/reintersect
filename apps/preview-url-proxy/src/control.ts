import type { HttpServerRequest } from "@effect/platform";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import {
  type PreviewAuthorizationRequest,
  PreviewAuthorizationResponse,
} from "@reintersect/effect/previewUrls";
import { Effect, Option } from "effect";
import { sessionCookieHeader } from "#cookies";
import { PreviewControlUnavailable } from "#errors";
import { WorkerEnv } from "#platform";

interface AuthorizeOptions {
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly publicUrl: URL;
  readonly origin: Option.Option<string>;
  readonly purpose: PreviewAuthorizationRequest["purpose"];
}

export const authorize = Effect.fn("preview.authorize")(function* ({
  request,
  publicUrl,
  origin,
  purpose,
}: AuthorizeOptions) {
  const env = yield* WorkerEnv;
  const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
  const cookie = sessionCookieHeader(request.headers, env.PREVIEW_PROXY_AUTH_COOKIE_PREFIX);

  return yield* HttpClientRequest.post(
    new URL("/internal/previews/authorize", env.PREVIEW_PROXY_BACKEND_URL),
  ).pipe(
    HttpClientRequest.bearerToken(env.PREVIEW_PROXY_SERVICE_SECRET),
    HttpClientRequest.setHeaders(cookie === "" ? {} : { cookie }),
    HttpClientRequest.bodyUnsafeJson({
      hostname: publicUrl.hostname,
      origin: Option.getOrNull(origin),
      purpose,
    } satisfies PreviewAuthorizationRequest),
    client.execute,
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
    Effect.flatMap(
      HttpClientResponse.schemaBodyJson(PreviewAuthorizationResponse, {
        onExcessProperty: "error",
      }),
    ),
    Effect.timeout("10 seconds"),
    Effect.catchTags({
      RequestError: () => new PreviewControlUnavailable(),
      ResponseError: () => new PreviewControlUnavailable(),
      ParseError: () => new PreviewControlUnavailable(),
      TimeoutException: () => new PreviewControlUnavailable(),
    }),
  );
});
