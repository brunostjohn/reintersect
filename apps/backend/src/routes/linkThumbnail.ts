import { RateLimiter } from "@effect/experimental";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { AssetThumbnailSigningSecret, verifyLinkThumbnailToken } from "@reintersect/effect/utils";
import { Duration, Effect, Option } from "effect";
import { resolveLinkImageVariant, type VariantSelector } from "#utils/assetVariants";

const LINK_THUMBNAIL_RATE_LIMIT = 120;
const LINK_THUMBNAIL_RATE_WINDOW = Duration.minutes(1);
const LINK_THUMBNAIL_CACHE_CONTROL = `public, max-age=${Duration.toSeconds(Duration.days(7))}`;
const PENDING_LINK_THUMBNAIL_CACHE_CONTROL = "no-store";
const LINK_THUMBNAIL_SELECTOR = Option.some<VariantSelector>({ width: 320, format: "webp" });

const notFound = HttpServerResponse.empty({ status: 404 });
const rateLimited = HttpServerResponse.empty({ status: 429 });

const serveLinkThumbnail = Effect.gen(function* () {
  const ratelimiter = yield* RateLimiter.RateLimiter;
  const db = yield* PrismaService;
  const { readFile } = yield* S3Service;
  const secret = yield* Effect.orDie(AssetThumbnailSigningSecret);
  const { webPageId, token } = yield* HttpLayerRouter.params;

  if (webPageId === undefined || token === undefined) return notFound;

  yield* Effect.annotateCurrentSpan({ webPageId });

  if (!verifyLinkThumbnailToken({ secret, webPageId, token })) return notFound;

  const exceeded = yield* ratelimiter
    .consume({
      key: `links::thumb::${webPageId}`,
      limit: LINK_THUMBNAIL_RATE_LIMIT,
      window: LINK_THUMBNAIL_RATE_WINDOW,
      tokens: 1,
      onExceeded: "fail",
      algorithm: "token-bucket",
    })
    .pipe(
      Effect.as(false),
      Effect.catchIf(
        (error) => error.reason === "Exceeded",
        () => Effect.succeed(true),
      ),
    );

  if (exceeded) return rateLimited;

  const image = yield* db.webPage
    .findUnique({
      where: { id: webPageId },
      select: { imageKey: true, imageWidth: true, imageTransformedAt: true },
    })
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.andThen(({ imageKey, ...webPage }) =>
        Option.map(Option.fromNullable(imageKey), (key) => ({ ...webPage, imageKey: key })),
      ),
    );
  const resolved = resolveLinkImageVariant({ ...image, selector: LINK_THUMBNAIL_SELECTOR });

  const bytes = yield* readFile({ bucket: "aphrodite", key: resolved.key });

  return HttpServerResponse.uint8Array(bytes, {
    contentType: resolved.original ? undefined : "image/webp",
    headers: {
      "Cache-Control": resolved.original
        ? PENDING_LINK_THUMBNAIL_CACHE_CONTROL
        : LINK_THUMBNAIL_CACHE_CONTROL,
      "Content-Length": String(bytes.byteLength),
    },
  });
}).pipe(
  Effect.catchTags({
    NoSuchElementException: () => Effect.succeed(notFound),
    S3Error: (error) =>
      error.cause._tag === "MissingObjectCause" ? Effect.succeed(notFound) : Effect.die(error),
  }),
  Effect.orDie,
);

export const LinkThumbnailRoute = HttpLayerRouter.route(
  "GET",
  "/link/thumb/:webPageId/:token",
  serveLinkThumbnail.pipe(Effect.withSpan("link.thumbnail")),
);
