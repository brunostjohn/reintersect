import {
  Headers as EffectHeaders,
  HttpBody,
  HttpClient,
  HttpLayerRouter,
  HttpMiddleware,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { dev } from "@reintersect/effect/utils";
import { Effect, FiberRef, Option, pipe } from "effect";

export const PosthogProxy = HttpLayerRouter.route(
  "*",
  "/events/*",
  Effect.fn("posthog.proxy")(
    function* (request) {
      const API_HOST = "eu.i.posthog.com";
      const ASSET_HOST = "eu-assets.i.posthog.com";

      const url = new URL(request.originalUrl);
      const hostname =
        url.pathname.startsWith("/events/static/") || url.pathname.startsWith("/events/array/")
          ? ASSET_HOST
          : API_HOST;

      const newUrl = `https://${hostname}${`${url.pathname.replace("/events", "")}${url.search}`}`;

      const webReq = yield* HttpServerRequest.toWeb(request);
      const forwardedHeaders = new Headers({
        "accept-encoding": "identity",
        host: hostname,
      });

      for (const header of ["accept", "content-type", "user-agent"]) {
        const value = webReq.headers.get(header);
        if (value) forwardedHeaders.set(header, value);
      }

      const webRes = yield* Effect.promise(
        async () =>
          await fetch(newUrl, {
            method: webReq.method,
            headers: forwardedHeaders,
            body: webReq.body,
          }),
      );

      const newHeaders = new Headers(webRes.headers);
      newHeaders.delete("access-control-allow-origin");
      newHeaders.delete("content-encoding");
      newHeaders.delete("content-length");

      const resp = new Response(webRes.body, {
        status: webRes.status,
        headers: newHeaders,
        statusText: webRes.statusText,
      });

      return HttpServerResponse.fromWeb(resp);
    },
    Effect.onError((e) => Effect.logError("Failed to handle posthog.proxy", { cause: e })),
  ),
);

export const SentryProxy = HttpLayerRouter.route(
  "*",
  "/envelope",
  Effect.fn("sentry.proxy")(
    function* (request) {
      const client = yield* HttpClient.HttpClient;

      if (dev) return HttpServerResponse.text("Sentry proxy is disabled in development");

      const body = yield* request.text;
      const remoteAddr = EffectHeaders.get(request.headers, "Cf-Connecting-Ip").pipe(
        Option.orElse(() => EffectHeaders.get(request.headers, "X-Forwarded-For")),
        Option.getOrElse(() => ""),
      );

      const header = yield* Effect.try({
        try: () => JSON.parse(body.split("\n")[0]),
        catch: () => new Error("Invalid envelope header"),
      }).pipe(Effect.orElseSucceed(() => ({})));

      const dsn = typeof header?.dsn === "string" ? header.dsn : undefined;
      if (!dsn) {
        return HttpServerResponse.text("No DSN found", { status: 400 });
      }

      const dsnParts = /https:\/\/(.*)@(.*)\/(.*)/.exec(dsn);
      if (!dsnParts) {
        return HttpServerResponse.text("Invalid DSN", { status: 400 });
      }

      const [, , dsnHost, dsnProjectId] = dsnParts;

      const LEGIT_DOMAIN = "o4508829613686784.ingest.de.sentry.io";

      if (dsnHost !== LEGIT_DOMAIN) {
        return HttpServerResponse.text("Invalid DSN", { status: 400 });
      }

      const headers = pipe(
        EffectHeaders.empty,
        EffectHeaders.set("host", dsnHost),
        EffectHeaders.set("x-forwarded-for", remoteAddr),
        EffectHeaders.set("content-type", "application/x-sentry-envelope"),
        EffectHeaders.set("accept-encoding", "identity"),
      );

      const res = yield* client.post(`https://${dsnHost}/api/${dsnProjectId}/envelope/`, {
        headers,
        body: HttpBody.text(body),
      });

      const newHeaders = pipe(
        res.headers,
        EffectHeaders.remove("access-control-allow-origin"),
        EffectHeaders.remove("content-encoding"),
        EffectHeaders.remove("content-length"),
        EffectHeaders.remove("transfer-encoding"),
        EffectHeaders.remove("connection"),
      );

      return HttpServerResponse.text(yield* res.text, { status: res.status }).pipe(
        HttpServerResponse.setHeaders(newHeaders),
      );
    },
    Effect.onError((e) => Effect.logError("Failed to handle sentry.proxy", { cause: e })),
    Effect.tap((response) =>
      response.status === 200 ? FiberRef.set(HttpMiddleware.loggerDisabled, true) : Effect.void,
    ),
  ),
);
