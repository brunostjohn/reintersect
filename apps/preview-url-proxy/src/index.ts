import { Headers, HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import {
  isPreviewHostname,
  PREVIEW_CONTROL_CONTRACT_VERSION,
} from "@reintersect/effect/previewUrls";
import { Effect, Match, Option } from "effect";
import { authorize } from "#control";
import { WorkerEnv } from "#platform";
import { proxyRequest } from "#proxy";
import { loginResponse, preflightResponse, unavailable } from "#responses";

declare const PREVIEW_RELEASE_SHA: string;

const HEALTH_PATH = "/__reintersect/preview-health";
const UNAVAILABLE_STATUS = {
  not_found: 404,
  forbidden: 403,
  waiting_for_server: 503,
  stopped: 410,
  expired: 410,
} as const;

const publicUrlOf = (request: HttpServerRequest.HttpServerRequest, env: CloudflareBindings) => {
  const publicUrl = new URL(request.originalUrl);

  if (!env.PREVIEW_PROXY_ROOT.endsWith(".reintersect.local")) return publicUrl;

  publicUrl.protocol = new URL(env.PREVIEW_PROXY_DASHBOARD_URL).protocol;
  publicUrl.port = env.PREVIEW_PROXY_PUBLIC_PORT;

  return publicUrl;
};

export const PreviewProxy = HttpLayerRouter.add(
  "*",
  "/*",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const env = yield* WorkerEnv;

    const publicUrl = publicUrlOf(request, env);

    if (!isPreviewHostname(publicUrl.hostname, env.PREVIEW_PROXY_ROOT)) {
      return unavailable(404, "Preview not found");
    }
    if (publicUrl.pathname === HEALTH_PATH) {
      return HttpServerResponse.unsafeJson(
        {
          releaseSha:
            typeof PREVIEW_RELEASE_SHA === "undefined" ? "development" : PREVIEW_RELEASE_SHA,
          contractVersion: PREVIEW_CONTROL_CONTRACT_VERSION,
        },
        { headers: { "cache-control": "no-store" } },
      );
    }

    const origin = Headers.get(request.headers, "origin");
    const preflight =
      request.method === "OPTIONS" &&
      Option.isSome(origin) &&
      Headers.has(request.headers, "access-control-request-method");
    const result = yield* authorize({
      request,
      publicUrl,
      origin,
      purpose: preflight ? "preflight" : "request",
    });

    return yield* Match.value(result).pipe(
      Match.when({ status: "unavailable" }, ({ reason }) =>
        Effect.succeed(unavailable(UNAVAILABLE_STATUS[reason], reason)),
      ),
      Match.when({ status: "login" }, () =>
        Effect.succeed(
          loginResponse({ request, publicUrl, dashboardUrl: env.PREVIEW_PROXY_DASHBOARD_URL }),
        ),
      ),
      Match.when({ status: "preflight" }, ({ allowedOrigin }) =>
        preflightResponse({ request, allowedOrigin }),
      ),
      Match.when({ status: "authorized" }, (authorized) =>
        preflight ||
        Option.exists(
          origin,
          (value) => value !== publicUrl.origin && value !== authorized.allowedOrigin,
        )
          ? Effect.succeed(unavailable(403, "Origin not allowed"))
          : proxyRequest({ request, publicUrl, authorized }),
      ),
      Match.exhaustive,
    );
  }).pipe(
    Effect.catchTags({
      PreviewControlUnavailable: () =>
        Effect.logWarning("Preview authorization unavailable").pipe(
          Effect.as(unavailable(503, "Preview authorization unavailable")),
        ),
      PreviewUpstreamUnavailable: () =>
        Effect.succeed(unavailable(502, "Preview server unavailable")),
      PreviewStreamClosed: () => Effect.succeed(unavailable(502, "Preview connection unavailable")),
    }),
  ),
);
