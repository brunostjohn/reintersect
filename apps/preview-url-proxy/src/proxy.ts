import type { HttpServerRequest } from "@effect/platform";
import type { AuthorizedPreview } from "#types";
import { FetchHttpClient, Headers, HttpServerResponse } from "@effect/platform";
import { Effect, Option } from "effect";
import { applicationSetCookies } from "#cookies";
import { PreviewUpstreamUnavailable } from "#errors";
import { responseHeaders, upstreamHeaders, webHeaders } from "#headers";
import { gatewayUrl } from "#responses";
import { websocketProxy } from "#websockets";

interface ProxyRequestOptions {
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly publicUrl: URL;
  readonly authorized: AuthorizedPreview;
}

export const proxyRequest = Effect.fn("preview.proxyRequest")(function* ({
  request,
  publicUrl,
  authorized,
}: ProxyRequestOptions) {
  const fetch = yield* FetchHttpClient.Fetch;
  const gateway = gatewayUrl(authorized.target.origin);

  if (Option.isNone(gateway)) return yield* new PreviewUpstreamUnavailable();

  const upstream = gateway.value;
  upstream.pathname = publicUrl.pathname;
  upstream.search = publicUrl.search;

  const response = yield* Effect.tryPromise({
    try: (signal) =>
      fetch(upstream, {
        method: request.method,
        headers: upstreamHeaders({
          headers: request.headers,
          publicUrl,
          target: authorized.target,
        }),
        body: (request.source as Request).body,
        redirect: "manual",
        signal,
      }),
    catch: () => new PreviewUpstreamUnavailable(),
  });
  const headers = responseHeaders({
    status: response.status,
    headers: Headers.fromInput(response.headers),
    publicUrl,
    target: authorized.target,
    redirectOrigins: authorized.redirectOrigins,
    allowedOrigin: authorized.allowedOrigin,
  });
  const cookies = applicationSetCookies({
    setCookie: response.headers.getSetCookie(),
    hostname: publicUrl.hostname,
  });
  const upgrading = Option.exists(
    Headers.get(request.headers, "upgrade"),
    (value) => value.toLowerCase() === "websocket",
  );

  if (response.status === 101 && upgrading) {
    return yield* websocketProxy({ response, headers, cookies });
  }

  return HttpServerResponse.raw(
    new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: webHeaders({ headers, cookies }),
    }),
    { status: response.status, statusText: response.statusText, headers },
  );
});
