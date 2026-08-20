import {
  Headers as EffectHeaders,
  HttpClient,
  HttpLayerRouter,
  HttpServerResponse,
} from "@effect/platform";
import { Cause, Duration, Effect, Option } from "effect";

const TOOLKIT_LOGO_CACHE_MAX_AGE = Duration.days(30);
const TOOLKIT_LOGO_CACHE_CONTROL = `public, max-age=${Duration.toSeconds(TOOLKIT_LOGO_CACHE_MAX_AGE)}, immutable`;
const TOOLKIT_LOGO_FALLBACK_CONTENT_TYPE = "image/svg+xml";
const TOOLKIT_LOGO_ORIGIN = "https://logos.composio.dev/api";
const TOOLKIT_LOGO_PLACEHOLDER_MARKER = "composio-fallback-grid";

const isToolkitSlug = (slug: string | undefined): slug is string =>
  slug !== undefined && /^[a-z0-9_-]+$/i.test(slug);

const notFound = HttpServerResponse.empty({ status: 404 });
const upstreamUnavailable = HttpServerResponse.empty({ status: 502 });

const serveToolkitLogo = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;
  const { slug } = yield* HttpLayerRouter.params;

  if (!isToolkitSlug(slug)) return notFound;

  const response = yield* client.get(`${TOOLKIT_LOGO_ORIGIN}/${slug}`);

  if (response.status !== 200) return upstreamUnavailable;

  const logo = yield* response.arrayBuffer;
  const bytes = new Uint8Array(logo);

  if (new TextDecoder().decode(bytes).includes(TOOLKIT_LOGO_PLACEHOLDER_MARKER)) return notFound;

  const contentType = EffectHeaders.get(response.headers, "content-type").pipe(
    Option.getOrElse(() => TOOLKIT_LOGO_FALLBACK_CONTENT_TYPE),
  );

  return HttpServerResponse.uint8Array(bytes, {
    contentType,
    headers: { "Cache-Control": TOOLKIT_LOGO_CACHE_CONTROL, Vary: "Origin" },
  });
});

export const ToolkitLogoProxy = HttpLayerRouter.route(
  "GET",
  "/toolkit-logo/:slug",
  serveToolkitLogo.pipe(
    Effect.withSpan("toolkitLogo.proxy"),
    Effect.catchTags({
      RequestError: () => Effect.succeed(upstreamUnavailable),
      ResponseError: () => Effect.succeed(upstreamUnavailable),
    }),
    Effect.onError((cause) =>
      Effect.logError("Failed to handle toolkitLogo.proxy", { cause: Cause.pretty(cause) }),
    ),
  ),
);
