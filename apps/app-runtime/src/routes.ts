import type { RuntimeRoute } from "#types";
import { ReintersectAppRuntimeSlugSchema } from "@reintersect/api/apps/runtime";
import { Data, Effect, Either, Match, Option, Schema } from "effect";
import { handleDispatch } from "#dispatch";
import { RuntimeRouteNotFound } from "#errors";
import { handleInbound } from "#inbound";
import { normalizedHost } from "#network";
import { RuntimeEnv } from "#platform";
import { errorResponse } from "#responses";

const Route = Data.taggedEnum<RuntimeRoute>();

const DISPATCH_PATH = /^\/([ihp])\/([A-Za-z0-9_-]{1,64})(\/.*)?$/;
const RESERVED_SLUGS = new Set(["dispatch", "staging", "www"]);

const dispatchHostRoute = (pathname: string) =>
  Option.fromNullable(DISPATCH_PATH.exec(pathname)).pipe(
    Option.map(
      ([, kind, id = "", rest = "/"]): RuntimeRoute =>
        Match.value(kind).pipe(
          Match.when("i", () => Route.Install({ installId: id, path: rest })),
          Match.when("p", () => Route.Preview({ previewId: id, path: rest })),
          Match.orElse(() => Route.InboundApp({ appId: id, path: rest })),
        ),
    ),
  );

const routeOf = (url: URL, root: string) => {
  const host = normalizedHost(url.hostname);
  const suffix = `.${root}`;

  if (host === `dispatch${suffix}`) return dispatchHostRoute(url.pathname);

  return Option.liftPredicate(
    host.slice(0, -suffix.length),
    (slug) =>
      host.endsWith(suffix) &&
      Schema.is(ReintersectAppRuntimeSlugSchema)(slug) &&
      !RESERVED_SLUGS.has(slug),
  ).pipe(Option.map((slug) => Route.InboundSlug({ slug, path: url.pathname })));
};

const routedResponse = Effect.fn("appRuntime.request")(function* (request: Request) {
  const env = yield* RuntimeEnv;

  const route = yield* Either.fromOption(
    routeOf(new URL(request.url), env.APP_RUNTIME_ROOT),
    () => new RuntimeRouteNotFound(),
  );

  return yield* Route.$match(route, {
    Install: (dispatch) => handleDispatch(request, dispatch),
    Preview: (dispatch) => handleDispatch(request, dispatch),
    InboundApp: (inbound) => handleInbound(request, inbound),
    InboundSlug: (inbound) => handleInbound(request, inbound),
  });
});

export const handleRequest = (request: Request) =>
  routedResponse(request).pipe(
    Effect.catchTags({
      RuntimeRouteNotFound: () => Effect.succeed(errorResponse(404, "not_found")),
      DispatchUnauthorized: ({ reason }) =>
        Effect.logWarning("Rejected dispatch", { reason }).pipe(
          Effect.as(errorResponse(401, "unauthorized")),
        ),
      DispatchTargetInvalid: () =>
        Effect.logWarning("Rejected dispatch target").pipe(
          Effect.as(errorResponse(400, "invalid_target")),
        ),
      AppNotFound: () => Effect.succeed(errorResponse(404, "app_not_found")),
      AppUnavailable: () => Effect.succeed(errorResponse(502, "app_unavailable")),
      BackendUnavailable: ({ endpoint }) =>
        Effect.logWarning("Backend callback unavailable", { endpoint }).pipe(
          Effect.as(errorResponse(503, "backend_unavailable")),
        ),
      RuntimeKeyMalformed: ({ variable }) =>
        Effect.logError("Runtime key is malformed", { variable }).pipe(
          Effect.as(errorResponse(500, "runtime_misconfigured")),
        ),
    }),
  );
