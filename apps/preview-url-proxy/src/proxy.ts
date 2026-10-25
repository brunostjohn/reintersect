import type { HttpServerRequest } from "@effect/platform";
import type { AuthorizedPreview, PreviewAuthTiming } from "#types";
import { FetchHttpClient, Headers, HttpServerResponse } from "@effect/platform";
import { Duration, Effect, Option } from "effect";
import { bridgeRequestHeaders, bridgeResponseHeaders, injectsBridge, withBridge } from "#bridge";
import { applicationSetCookies, setGrantCookie } from "#cookies";
import { PreviewUpstreamUnavailable } from "#errors";
import { responseHeaders, serverTiming, upstreamHeaders, webHeaders } from "#headers";
import { WorkerEnv } from "#platform";
import { gatewayUrl } from "#responses";
import { websocketProxy } from "#websockets";

interface ProxyRequestOptions {
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly publicUrl: URL;
  readonly authorized: AuthorizedPreview;
  readonly viewer: Option.Option<string>;
  readonly auth: PreviewAuthTiming;
  readonly grant: Effect.Effect<Option.Option<string>, never, WorkerEnv>;
}

export const proxyRequest = Effect.fn("preview.proxyRequest")(function* ({
  request,
  publicUrl,
  authorized,
  viewer,
  auth,
  grant,
}: ProxyRequestOptions) {
  const env = yield* WorkerEnv;
  const fetch = yield* FetchHttpClient.Fetch;

  const gateway = gatewayUrl(authorized.target.origin);

  if (Option.isNone(gateway)) return yield* new PreviewUpstreamUnavailable();

  yield* Effect.annotateCurrentSpan("preview.auth", auth.desc);

  const upstream = gateway.value;
  upstream.pathname = publicUrl.pathname;
  upstream.search = publicUrl.search;

  const upgrading = Option.exists(
    Headers.get(request.headers, "upgrade"),
    (value) => value.toLowerCase() === "websocket",
  );
  const [elapsed, response] = yield* Effect.timed(
    Effect.tryPromise({
      try: (signal) =>
        fetch(upstream, {
          method: request.method,
          headers: upstreamHeaders({
            headers: bridgeRequestHeaders(request.headers),
            publicUrl,
            target: authorized.target,
            viewer,
            authCookiePrefix: env.PREVIEW_PROXY_AUTH_COOKIE_PREFIX,
          }),
          body: (request.source as Request).body,
          redirect: "manual",
          signal,
        }),
      catch: () => new PreviewUpstreamUnavailable(),
    }),
  );
  const issued = yield* upgrading ? Effect.succeedNone : grant;
  const upstreamResponseHeaders = Headers.fromInput(response.headers);
  const bridged = injectsBridge({
    method: request.method,
    requestHeaders: request.headers,
    status: response.status,
    responseHeaders: upstreamResponseHeaders,
  });
  const proxiedHeaders = Headers.set(
    responseHeaders({
      status: response.status,
      headers: upstreamResponseHeaders,
      publicUrl,
      target: authorized.target,
      redirectOrigins: authorized.redirectOrigins,
      allowedOrigin: authorized.allowedOrigin,
    }),
    "server-timing",
    serverTiming(Headers.get(upstreamResponseHeaders, "server-timing"), [
      { name: "rei-auth", dur: Duration.toMillis(auth.elapsed), desc: auth.desc },
      { name: "rei-upstream", dur: Duration.toMillis(elapsed) },
    ]),
  );
  const headers = bridged ? bridgeResponseHeaders(proxiedHeaders) : proxiedHeaders;
  const cookies = applicationSetCookies({
    setCookie: response.headers.getSetCookie(),
    hostname: publicUrl.hostname,
    authCookiePrefix: env.PREVIEW_PROXY_AUTH_COOKIE_PREFIX,
  });

  if (response.status === 101 && upgrading) {
    return yield* websocketProxy({ response, headers, cookies });
  }

  return HttpServerResponse.raw(
    new Response(bridged ? withBridge(response).body : response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: webHeaders({
        headers,
        cookies: Option.match(issued, {
          onNone: () => cookies,
          onSome: (value) =>
            setGrantCookie({ cookies, prefix: env.PREVIEW_PROXY_AUTH_COOKIE_PREFIX, value }),
        }),
      }),
    }),
    { status: response.status, statusText: response.statusText, headers },
  );
});
