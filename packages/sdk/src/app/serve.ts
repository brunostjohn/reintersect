import type { InstallTokens } from "./installTokens";
import type { RouterRequest, RouterRuntime } from "./router";
import { REINTERSECT_APP_DELIVERY_CLASS_HEADER } from "@reintersect/api/apps";
import { Array, Effect, Option, Stream } from "effect";
import { bodyTooLarge, collectText, declaredTooLarge } from "./body";
import { ReintersectAppDeliveryInvalidError } from "./errors";
import { serveMcp } from "./mcpServe";
import { appPathOf, DELIVERY_PATH, isMcpPath } from "./paths";
import { errorResponse, logFailure, notFound } from "./responses";
import { routeRequest } from "./router";
import { methodNotAllowed, routeCandidates, runRoute } from "./routing";
import { WEBHOOK_SIGNATURE_HEADER } from "./webhookSignature";

export interface ServeRuntime extends RouterRuntime {
  readonly root: string;
  readonly installTokens: InstallTokens;
}

const unreadable = () =>
  new ReintersectAppDeliveryInvalidError({
    message: "The delivery body could not be read.",
    reason: "not-json",
  });

const readBody = (request: Request) =>
  Option.match(Option.fromNullable(request.body), {
    onNone: () => Effect.succeed(""),
    onSome: (body) =>
      collectText(Stream.fromReadableStream({ evaluate: () => body, onError: unreadable })),
  });

const routerRequest = (request: Request): RouterRequest => ({
  method: request.method,
  headers: request.headers,
  body: declaredTooLarge(request.headers) ? Effect.fail(bodyTooLarge()) : readBody(request),
});

const signedDelivery = (headers: Headers) =>
  headers.has(REINTERSECT_APP_DELIVERY_CLASS_HEADER) && headers.has(WEBHOOK_SIGNATURE_HEADER);

const routeMethodOf = (method: string) => (method === "HEAD" ? "GET" : method);

const withoutBody = (request: Request) => (response: Response) =>
  request.method === "HEAD"
    ? new Response(null, { status: response.status, headers: response.headers })
    : response;

const serveRoute = (runtime: ServeRuntime, request: Request, url: URL, path: string) => {
  const candidates = routeCandidates(runtime.app.routes ?? [], path);
  const method = routeMethodOf(request.method);

  return Option.match(
    Array.findFirst(candidates, ({ route }) => route.method === method),
    {
      onNone: () =>
        Effect.succeed(
          Array.isNonEmptyReadonlyArray(candidates) ? methodNotAllowed(candidates) : notFound(),
        ),
      onSome: (candidate) =>
        runRoute({
          ...candidate,
          app: runtime.app,
          installTokens: runtime.installTokens,
          request,
          url,
          waitUntil: runtime.waitUntil,
        }).pipe(
          Effect.map(withoutBody(request)),
          Effect.tapError(logFailure("Reintersect route failed")),
          Effect.catchAll((error) => Effect.succeed(errorResponse(error))),
        ),
    },
  );
};

export const serveRequest = Effect.fn("ReintersectApp.serve")(function* (
  runtime: ServeRuntime,
  request: Request,
) {
  const url = new URL(request.url);
  const path = appPathOf(runtime.root, url.pathname);

  if (path === DELIVERY_PATH || signedDelivery(request.headers))
    return yield* routeRequest(runtime, routerRequest(request));
  if (!isMcpPath(path)) return yield* serveRoute(runtime, request, url, path);

  return yield* Option.match(Option.fromNullable(runtime.app.mcp), {
    onNone: () => Effect.succeed(notFound()),
    onSome: (mcp) =>
      serveMcp({ app: runtime.app, mcp, request, path }).pipe(
        Effect.tapError(logFailure("Reintersect MCP request failed")),
        Effect.catchAll((error) => Effect.succeed(errorResponse(error))),
      ),
  });
});
