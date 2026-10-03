import type { SlackDownloadImageOptions, SlackImage } from "./types";
import { Buffer } from "node:buffer";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Array, Chunk, Effect, Option, pipe, Stream, String } from "effect";
import { SlackApiError, SlackPlatformCause, SlackRequestCause } from "#errors/slack";
import { isRasterImageMimeType } from "#imageVariants/index";
import { failOnStatus, parseHeaderNumber, parseUrl, READ_RETRY_SCHEDULE } from "./calls";

const IMAGE_MAX_REDIRECTS = 3;

const GRAVATAR_HOST = "secure.gravatar.com";

const GRAVATAR_IMAGE_PROXY_HOSTS = ["i0.wp.com", "i1.wp.com", "i2.wp.com", "i3.wp.com"];

const isSlackHostname = (hostname: string) =>
  hostname.endsWith(".slack-edge.com") || hostname.endsWith(".slack.com");

const proxiesSlackImage = (url: URL) =>
  Array.contains(GRAVATAR_IMAGE_PROXY_HOSTS, url.hostname) &&
  pipe(url.pathname, String.split("/"), Array.get(1), Option.exists(isSlackHostname));

const isAllowedImageHost = (url: URL) =>
  url.protocol === "https:" &&
  (isSlackHostname(url.hostname) || url.hostname === GRAVATAR_HOST || proxiesSlackImage(url));

const platformFailure = (code: string) =>
  new SlackApiError({ operation: "imageDownload", cause: new SlackPlatformCause({ code }) });

const requestFailure = (message: string) =>
  new SlackApiError({ operation: "imageDownload", cause: new SlackRequestCause({ message }) });

const mediaType = (header: string | undefined) =>
  pipe(
    Option.fromNullable(header),
    Option.map((value) =>
      pipe(value, String.split(";"), Array.headNonEmpty, String.trim, String.toLowerCase),
    ),
    Option.map((type) => (type === "image/jpg" ? "image/jpeg" : type)),
    Option.getOrElse(() => ""),
  );

export const makeImageDownloader = Effect.fn("slack.makeImageDownloader")(function* (
  fakeSlackOrigin: Option.Option<string>,
) {
  const platformHttpClient = yield* HttpClient.HttpClient;

  const allowed = (url: string) =>
    parseUrl(url).pipe(
      Option.exists(
        (parsed) => isAllowedImageHost(parsed) || Option.contains(fakeSlackOrigin, parsed.origin),
      ),
    );
  const client = platformHttpClient.pipe(
    HttpClient.withScope,
    HttpClient.transform((response, request) =>
      Effect.if(allowed(request.url), {
        onTrue: () => response,
        onFalse: () => Effect.fail(platformFailure("forbidden")),
      }),
    ),
    HttpClient.followRedirects(IMAGE_MAX_REDIRECTS),
  );

  return Effect.fn("slack.downloadImage")(
    function* ({ url, maxBytes }: SlackDownloadImageOptions) {
      const response = yield* client.execute(HttpClientRequest.get(url)).pipe(
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
        Effect.catchTags({
          RequestError: ({ reason }) =>
            Effect.fail(requestFailure(`Slack image request failed: ${reason}`)),
          ResponseError: ({ reason }) =>
            Effect.fail(requestFailure(`Slack image response failed: ${reason}`)),
        }),
      );
      const contentType = mediaType(response.headers["content-type"]);

      yield* failOnStatus("imageDownload", response);
      yield* Effect.when(
        Effect.fail(platformFailure("unsupported_type")),
        () => !isRasterImageMimeType(contentType),
      );
      yield* Effect.when(Effect.fail(platformFailure("too_large")), () =>
        Option.exists(
          parseHeaderNumber(response.headers["content-length"]),
          (length) => length > maxBytes,
        ),
      );

      const chunks = yield* response.stream.pipe(
        Stream.mapError(() => requestFailure("The Slack image stream failed.")),
        Stream.mapAccumEffect(0, (total, chunk) =>
          Effect.if(total + chunk.length > maxBytes, {
            onTrue: () => Effect.fail(platformFailure("too_large")),
            onFalse: () => Effect.succeed([total + chunk.length, chunk] as const),
          }),
        ),
        Stream.runCollect,
      );

      const image: SlackImage = {
        contentType,
        bytes: Buffer.concat(Chunk.toReadonlyArray(chunks)),
      };

      return image;
    },
    Effect.scoped,
    Effect.retry(READ_RETRY_SCHEDULE),
  );
});
