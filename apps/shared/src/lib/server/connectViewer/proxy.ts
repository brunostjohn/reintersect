import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { HttpClient, HttpClientRequest } from "@effect/platform";
import { Array, Duration, Effect, identity, Option, pipe } from "effect";
import { sharedBackendUrl } from "$lib/server/deployment";

const VIEWER_PROXY_TIMEOUT = Duration.seconds(8);

const VIEWER_READ_PATH =
  /^(?:circle|gate|chat|conversations(?:\/[^/]+(?:\/replies|\/calls\/[^/]+)?)?)$/u;

const VIEWER_WRITE_PATH = /^opened$/u;

const NULL_BODY_STATUSES = [204, 205, 304];

const HTTP_NOT_FOUND = 404;

const HTTP_BAD_GATEWAY = 502;

const HTTP_SERVICE_UNAVAILABLE = 503;

const HTTP_GATEWAY_TIMEOUT = 504;

const PROXY_HEADERS = { "cache-control": "private, no-store" };

export type ConnectViewProxyRequest =
  | { readonly method: "GET"; readonly search: string }
  | { readonly method: "POST"; readonly body: string };

export interface ProxyConnectViewOptions {
  readonly view: ConnectViewPathOptions;
  readonly path: string;
  readonly token: Option.Option<string>;
  readonly request: ConnectViewProxyRequest;
}

const isProxiedPath = ({ path, request }: Pick<ProxyConnectViewOptions, "path" | "request">) =>
  (request.method === "GET" ? VIEWER_READ_PATH : VIEWER_WRITE_PATH).test(path);

const emptyResponse = (status: number) => new Response(null, { status, headers: PROXY_HEADERS });

const backendViewUrl = Effect.fn("shared.connect.viewer.proxyUrl")(function* ({
  view,
  path,
}: Pick<ProxyConnectViewOptions, "view" | "path">) {
  const baseUrl = yield* Effect.orDie(sharedBackendUrl);

  const segments = Array.map([view.connectionId, view.key, ...path.split("/")], encodeURIComponent);

  return new URL(`/connect/view/${Array.join(segments, "/")}`, baseUrl);
});

const outgoingRequest = (url: URL, request: ConnectViewProxyRequest) =>
  request.method === "GET"
    ? HttpClientRequest.get(`${url.href}${request.search}`)
    : HttpClientRequest.post(url).pipe(
        HttpClientRequest.bodyText(request.body, "application/json"),
      );

export const proxyConnectView = Effect.fn("shared.connect.viewer.proxy")(
  function* ({ view, path, token, request }: ProxyConnectViewOptions) {
    const client = yield* HttpClient.HttpClient;

    if (!isProxiedPath({ path, request })) return emptyResponse(HTTP_NOT_FOUND);

    const url = yield* backendViewUrl({ view, path });
    const outgoing = pipe(outgoingRequest(url, request), HttpClientRequest.acceptJson, (base) =>
      Option.match(token, {
        onNone: () => base,
        onSome: (bearer) => HttpClientRequest.bearerToken(base, bearer),
      }),
    );

    yield* Effect.annotateCurrentSpan("shared.connect.viewer.signed_in", Option.isSome(token));

    const response = yield* HttpClient.withTracerDisabledWhen(client, () => true).execute(outgoing);
    const { status } = response;

    if (Array.contains(NULL_BODY_STATUSES, status)) return emptyResponse(status);

    const body = yield* response.arrayBuffer;
    const contentType = Option.getOrElse(
      Option.fromNullable(response.headers["content-type"]),
      () => "application/json",
    );

    return new Response(body, {
      status,
      headers: { ...PROXY_HEADERS, "content-type": contentType },
    });
  },
  Effect.timeoutTo({
    duration: VIEWER_PROXY_TIMEOUT,
    onSuccess: identity,
    onTimeout: () => emptyResponse(HTTP_GATEWAY_TIMEOUT),
  }),
  Effect.catchTags({
    RequestError: () => Effect.succeed(emptyResponse(HTTP_SERVICE_UNAVAILABLE)),
    ResponseError: () => Effect.succeed(emptyResponse(HTTP_BAD_GATEWAY)),
  }),
);
